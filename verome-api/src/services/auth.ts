/**
 * Accounts and sessions.
 *
 * There is no sign-up step and nothing is verified: signing in with an email address or phone number creates the account the
 * first time. Every account starts with the same password (MUJIK_DEFAULT_PASSWORD, "123456" when unset, until the owner changes it
 * in the dashboard, where an account can also be blocked or get a password of its own). Stored as salted PBKDF2 hashes.
 */
import { env, getDb } from "../db/index.ts";
import { settings } from "./settings.ts";

const ITERATIONS = 100_000;
const enc = new TextEncoder();

export type User = { id: string; email: string | null; phone: string | null };

export const defaultPassword = () => env("MUJIK_DEFAULT_PASSWORD") || "123456";

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b instanceof Uint8Array ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer : b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const unhex = (s: string) => new Uint8Array(s.match(/../g)!.map((h) => parseInt(h, 16)));
export const randomHex = (bytes: number) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

async function pbkdf2(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations }, key, 256));
}
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${hex(salt)}$${await pbkdf2(password, salt, ITERATIONS)}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, iter, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !salt || !hash) return false;
  const got = await pbkdf2(password, unhex(salt), Number(iter));
  // constant-time comparison
  let diff = got.length ^ hash.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ (hash.charCodeAt(i) || 0);
  return diff === 0;
}

/** An email address (lower-cased) or a phone number (digits, optional leading +), or null when it is neither. */
export function parseIdentifier(raw: unknown): { kind: "email" | "phone"; value: string } | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (s.includes("@")) {
    const email = s.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254 ? { kind: "email", value: email } : null;
  }
  const phone = s.replace(/[\s\-().]/g, "");
  return /^\+?\d{7,15}$/.test(phone) ? { kind: "phone", value: phone } : null;
}

/** The owner has cut off this listener's music, or everybody's (services/devices.ts); what they are told then. */
export const IS_CUT = "(user_id IN (SELECT user_id FROM cuts) OR EXISTS (SELECT 1 FROM settings WHERE key = 'streams' AND value = 'false'))";
export const REFUSED = "Server error. Try again later.";

export type LoginResult = { ok: true; token: string; user: User; created: boolean } | { ok: false; status: number; error: string };

/** `mayCreate` false: only an account that exists already. */
export async function login(identifier: unknown, password: unknown, mayCreate = true): Promise<LoginResult> {
  const id = parseIdentifier(identifier);
  if (!id) return { ok: false, status: 400, error: "Enter a valid email address or phone number." };
  if (typeof password !== "string" || !password) return { ok: false, status: 400, error: "Enter your password." };
  const db = await getDb();
  const col = id.kind === "email" ? "email" : "phone";
  const found = await db.run(`SELECT id, email, phone, password_hash, blocked_at FROM users LEFT JOIN account_rules ON user_id = id WHERE ${col} = ?`, [id.value]);
  let user: User;
  let created = false;
  if (found.length) {
    const row = found[0];
    if (!(await verifyPassword(password, String(row.password_hash)))) return { ok: false, status: 401, error: "Wrong password." };
    if (row.blocked_at) return { ok: false, status: 403, error: "This account has been blocked." };
    user = { id: String(row.id), email: (row.email as string | null) ?? null, phone: (row.phone as string | null) ?? null };
  } else if (!mayCreate) {
    return { ok: false, status: 404, error: "There is no Mujik account with that yet. Use the one you sign in to the app with." };
  } else {
    // First sign-in: the account is created with the shared default password, so only that password opens it.
    const s = await settings(true);
    if (!s.signups) return { ok: false, status: 403, error: "There is no account with that, and new ones can’t be made right now." };
    if (s.password ? !(await verifyPassword(password, s.password)) : password !== defaultPassword()) return { ok: false, status: 401, error: "Wrong password." };
    user = { id: randomHex(12), email: id.kind === "email" ? id.value : null, phone: id.kind === "phone" ? id.value : null };
    await db.run("INSERT INTO users (id, email, phone, password_hash, created_at) VALUES (?, ?, ?, ?, ?)", [user.id, user.email, user.phone, await hashPassword(password), Date.now()]);
    created = true;
  }
  const [{ cut }] = await db.run(`SELECT ${IS_CUT} AS cut FROM (SELECT ? AS user_id)`, [user.id]);
  if (cut) return { ok: false, status: 503, error: REFUSED };
  return { ok: true, token: await openSession(user.id), user, created };
}

/** A new session for a listener; returns what the device has to send along. */
export async function openSession(userId: string, days?: number): Promise<string> {
  days ??= (await settings()).days;
  const token = randomHex(32), now = Date.now();
  await (await getDb()).batch([
    ["INSERT INTO sessions (token_hash, user_id, created_at, expires_at) SELECT ?1, ?2, ?3, ?4 WHERE NOT EXISTS (SELECT 1 FROM account_rules WHERE user_id = ?2 AND blocked_at IS NOT NULL)", [await sha256(token), userId, now, now + days * 86_400_000]],
    ["DELETE FROM sessions WHERE expires_at < ?", [now]],
  ]);
  return token;
}

/** What a request's session is stored under; null without one. */
export const bearerHash = async (req: Request): Promise<string | null> => { const t = bearer(req); return t ? await sha256(t) : null; };
const bearer = (req: Request) => /^Bearer\s+([0-9a-f]{64})$/i.exec(req.headers.get("Authorization") || "")?.[1] ?? null;

/** The signed-in user for a request, or null. */
export async function userFromRequest(req: Request): Promise<User | null> {
  const token = bearer(req);
  if (!token) return null;
  const rows = await (await getDb()).run(
    "SELECT u.id, u.email, u.phone FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
    [await sha256(token), Date.now()],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return { id: String(r.id), email: (r.email as string | null) ?? null, phone: (r.phone as string | null) ?? null };
}

export async function logout(req: Request): Promise<void> {
  const token = bearer(req);
  if (token) await (await getDb()).run("DELETE FROM sessions WHERE token_hash = ?", [await sha256(token)]);
}