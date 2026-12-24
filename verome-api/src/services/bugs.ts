/** Bug reports and crash logs sent by the app, and how the developer reads them. */
import { type Arg, getDb } from "../db/index.ts";
import { BUGS_KEY } from "./bugs-key.ts";

const DAY = 86_400_000;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");

/** Stores a report. A crash that is known already is only counted. Null: too many today. */
export async function addReport(userId: string, b: Record<string, unknown>): Promise<string | null> {
  const db = await getDb(), now = Date.now(), crash = b.kind === "crash";
  const sig = crash ? text(b.sig, 200) : "", version = text(b.version, 20), platform = text(b.platform, 160);
  const [mine, same] = await db.batch([
    ["SELECT COUNT(*) AS n FROM reports WHERE user_id = ? AND kind = ? AND created_at > ?", [userId, crash ? "crash" : "report", now - DAY]],
    ["SELECT id FROM reports WHERE kind = 'crash' AND status = 'open' AND sig = ? AND sig <> '' LIMIT 1", [sig]],
  ]);
  if (same.length) {
    await db.run("UPDATE reports SET times = times + 1, seen_at = ?, version = ? WHERE id = ?", [now, version, same[0].id]);
    return String(same[0].id);
  }
  if (Number(mine[0].n) >= 20) return null;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (x) => x.toString(16).padStart(2, "0")).join("");
  await db.batch([
    ["DELETE FROM reports WHERE status <> 'open' AND seen_at < ?", [now - 180 * DAY]],
    ["INSERT INTO reports (id, user_id, kind, sig, area, text, log, version, platform, created_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [id, userId, crash ? "crash" : "report", sig, text(b.area, 40), text(b.text, 2000), text(b.log, 20_000), version, platform, now, now]],
  ]);
  return id;
}
/** What became of the listener's own reports. */
export async function myReports(userId: string) {
  const rows = await (await getDb()).run("SELECT id, area, text, status, fixed_in, created_at FROM reports WHERE user_id = ? AND kind = 'report' ORDER BY created_at DESC LIMIT 20", [userId]);
  return rows.map((r) => ({ id: r.id, area: r.area, text: r.text, status: r.status, fixedIn: r.fixed_in, at: r.created_at }));
}

/* ---------- the developer's side ---------- */
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
/** True when the request was signed, within the last five minutes, by the holder of the private key. */
export async function signedByOwner(req: Request, body: string, key = BUGS_KEY): Promise<boolean> {
  const at = Number(req.headers.get("x-bugs-time")), sign = req.headers.get("x-bugs-sign");
  if (!key || !sign || !(Math.abs(Date.now() - at) < 5 * 60_000)) return false;
  try {
    const url = new URL(req.url);
    url.searchParams.delete("path"); // Vercel adds it (from the file name "[...path]"), so the sender could not sign it
    const pub = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: key.x, y: key.y }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, bytes(sign), new TextEncoder().encode(`${req.method}\n${url.pathname}${url.search}\n${at}\n${body}`));
  } catch { return false; }
}
/** Reports without who sent them. */
export async function listReports(status: string) {
  const all = status === "all";
  const rows = await (await getDb()).run(
    `SELECT id, kind, area, text, log, version, platform, times, status, fixed_in, created_at, seen_at FROM reports ${all ? "" : "WHERE status = ?"} ORDER BY kind = 'report' DESC, times DESC, seen_at DESC LIMIT 100`,
    all ? [] : [status || "open"],
  );
  return rows;
}
export async function closeReports(ids: string[], status: "fixed" | "dismissed" | "open", version: string): Promise<number> {
  const args: Arg[] = [status, status === "fixed" ? version.slice(0, 20) : null, Date.now(), ...ids];
  const rows = await (await getDb()).run(`UPDATE reports SET status = ?, fixed_in = ?, seen_at = ? WHERE id IN (${ids.map(() => "?").join(", ")}) RETURNING id`, args);
  return rows.length;
}
