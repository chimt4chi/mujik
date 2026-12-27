/**
 * The owner's dashboard. All accounts can share one password, so no account can be the admin's: the way in is the private key on
 * the owner's computer (`node scripts/admin.mjs`). It signs for a link that works once and for five minutes, and the browser that opens it gets
 * a cookie of its own. From there a link for one more device can be made. The database only has hashes of links and cookies.
 */
import { getDb } from "../db/index.ts";
import { defaultPassword, hashPassword, randomHex, sha256 } from "./auth.ts";
import { saveSettings, settings } from "./settings.ts";

const DAY = 86_400_000, LINK_MS = 5 * 60_000;
export const ADMIN_DAYS = 30;
/** Like in devices.ts: not heard of for longer means gone. */
const ONLINE_MS = 90_000;

/* ---------- Getting in ---------- */
export async function newLink(): Promise<string> {
  const code = randomHex(32), now = Date.now();
  await (await getDb()).batch([
    ["DELETE FROM admin_keys WHERE expires_at < ?", [now]],
    ["INSERT INTO admin_keys (hash, kind, name, created_at, expires_at) VALUES (?, 'link', '', ?, ?)", [await sha256(code), now, now + LINK_MS]],
  ]);
  return code;
}
/** Uses up a link. Returns what the browser's cookie is to hold, or null. */
export async function openLink(code: string, name: string): Promise<string | null> {
  if (!/^[0-9a-f]{64}$/.test(code)) return null;
  const db = await getDb(), now = Date.now();
  const used = await db.run("DELETE FROM admin_keys WHERE hash = ? AND kind = 'link' AND expires_at > ? RETURNING hash", [await sha256(code), now]);
  if (!used.length) return null;
  const token = randomHex(32);
  await db.run("INSERT INTO admin_keys (hash, kind, name, created_at, expires_at) VALUES (?, 'browser', ?, ?, ?)", [await sha256(token), name, now, now + ADMIN_DAYS * DAY]);
  return token;
}
/** The stored hash of the browser that asks; null for everybody else. */
export async function adminOf(req: Request): Promise<string | null> {
  const token = /(?:^|;\s*)mujik_admin=([0-9a-f]{64})(?:;|$)/.exec(req.headers.get("cookie") ?? "")?.[1];
  if (!token) return null;
  const rows = await (await getDb()).run("SELECT hash FROM admin_keys WHERE hash = ? AND kind = 'browser' AND expires_at > ?", [await sha256(token), Date.now()]);
  return rows.length ? String(rows[0].hash) : null;
}
export async function browsers(me: string) {
  const rows = await (await getDb()).run("SELECT hash, name, created_at FROM admin_keys WHERE kind = 'browser' AND expires_at > ? ORDER BY created_at DESC", [Date.now()]);
  return rows.map((r) => ({ id: String(r.hash).slice(0, 16), name: r.name, at: r.created_at, me: r.hash === me }));
}
export const endBrowser = async (id: string) => { await (await getDb()).run("DELETE FROM admin_keys WHERE kind = 'browser' AND substr(hash, 1, 16) = ?", [id]); };

/* ---------- Looking ---------- */
const parse = (v: unknown) => { try { return JSON.parse(String(v)); } catch { return null; } };
const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");
const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : 0);

/** Who is connected, what plays there, and the numbers at the top. */
export async function live() {
  const now = Date.now();
  const [on, [n]] = await (await getDb()).batch([
    [`SELECT d.user_id, d.device_id, d.name, d.state, d.seen_at, COALESCE(u.email, u.phone) AS account
      FROM devices d JOIN users u ON u.id = d.user_id WHERE d.seen_at > ? ORDER BY d.seen_at DESC LIMIT 500`, [now - ONLINE_MS]],
    [`SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS fresh,
      (SELECT COUNT(DISTINCT user_id) FROM devices WHERE seen_at > ?2) AS today,
      (SELECT COUNT(*) FROM app_downloads) AS downloads, (SELECT COUNT(*) FROM reports WHERE status = 'open') AS reports`, [now - 7 * DAY, now - DAY]],
  ]);
  return {
    numbers: n,
    devices: on.map((d) => {
      const s = parse(d.state) ?? {};
      return {
        user: d.user_id, id: d.device_id, name: d.name, account: d.account, age: now - Number(d.seen_at),
        title: str(s.title), artist: str(s.artist), art: str(s.art), playing: !!s.playing, busy: !!s.busy, video: !!s.video, pos: num(s.pos), dur: num(s.dur),
      };
    }),
  };
}

export async function people() {
  const now = Date.now();
  const rows = await (await getDb()).run(
    `SELECT u.id, COALESCE(u.email, u.phone) AS account, u.created_at AS joined, r.blocked_at, COALESCE(r.own_password, 0) AS own,
      (SELECT COUNT(*) FROM sessions s WHERE s.user_id = u.id AND s.expires_at > ?1) AS signins,
      (SELECT MAX(seen_at) FROM devices d WHERE d.user_id = u.id) AS seen
     FROM users u LEFT JOIN account_rules r ON r.user_id = u.id ORDER BY COALESCE(seen, u.created_at) DESC LIMIT 5000`, [now]);
  return rows.map((r) => ({
    id: r.id, account: r.account, joined: r.joined, seen: r.seen, online: Number(r.seen ?? 0) > now - ONLINE_MS,
    signins: r.signins, blocked: !!r.blocked_at, own: !!r.own,
  }));
}

/* ---------- Changing ---------- */
/** Tables with a listener's things; deleting an account empties them all. */
const OF_USER = ["sessions", "user_data", "devices", "device_commands", "device_live", "reports", "app_downloads", "voice_uses", "account_rules"];
const out = (id: string): [string, string[]][] => ["sessions", "devices", "device_live", "device_commands"].map((t) => [`DELETE FROM ${t} WHERE user_id = ?`, [id]]);
const rule = (id: string, col: "blocked_at" | "own_password", v: number | null): [string, (string | number | null)[]] =>
  [`INSERT INTO account_rules (user_id, ${col}) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET ${col} = excluded.${col}`, [id, v]];

export const goodPassword = (p: unknown): p is string => typeof p === "string" && p.length >= 6 && p.length <= 200;

export type Deed = "block" | "unblock" | "signout" | "password" | "shared" | "delete";
/** False: no such account. */
export async function change(id: string, deed: Deed, password = ""): Promise<boolean> {
  const db = await getDb();
  if (!(await db.run("SELECT id FROM users WHERE id = ?", [id])).length) return false;
  if (deed === "block") await db.batch([rule(id, "blocked_at", Date.now()), ...out(id)]);
  else if (deed === "unblock") await db.batch([rule(id, "blocked_at", null)]);
  else if (deed === "signout") await db.batch(out(id));
  else if (deed === "password") await db.batch([["UPDATE users SET password_hash = ? WHERE id = ?", [await hashPassword(password), id]], rule(id, "own_password", 1), ...out(id)]);
  else if (deed === "shared") await db.batch([["UPDATE users SET password_hash = ? WHERE id = ?", [await sharedHash(), id]], rule(id, "own_password", 0), ...out(id)]);
  else await db.batch([...OF_USER.map((t): [string, string[]] => [`DELETE FROM ${t} WHERE user_id = ?`, [id]]), ["DELETE FROM users WHERE id = ?", [id]]]);
  return true;
}
const sharedHash = async () => { return (await settings(true)).password || await hashPassword(defaultPassword()); };

/** Everybody but the owner's dashboard. */
export const signOutAll = async () => { await (await getDb()).batch(["sessions", "devices", "device_live", "device_commands"].map((t) => [`DELETE FROM ${t}`])); };

/** The shared password: for new accounts, and with `everyone` for all that did not get one of their own. */
export async function sharePassword(password: string, everyone: boolean, signOut: boolean): Promise<void> {
  const hash = await hashPassword(password);
  if (everyone) await (await getDb()).run("UPDATE users SET password_hash = ? WHERE id NOT IN (SELECT user_id FROM account_rules WHERE own_password = 1)", [hash]);
  await saveSettings({ password: hash, passwordAt: Date.now() });
  if (signOut) await signOutAll();
}
