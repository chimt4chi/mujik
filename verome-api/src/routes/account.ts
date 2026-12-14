/**
 * Account routes
 *   POST /api/auth/login        { identifier, password } -> { token, user }   (creates the account on first use)
 *   POST /api/auth/logout
 *   GET  /api/auth/me
 *   GET  /api/me/data           every saved document of the signed-in user
 *   GET|PUT /api/me/data/:key   one document (liked songs, playlists, history, taste, queue)
 */
import { error, json } from "../helpers/response.ts";
import { getDb } from "../db/index.ts";
import { login, logout, userFromRequest } from "../services/auth.ts";

/** The documents a listener can store. */
const KEYS = new Set(["favs", "playlists", "history", "prefs", "session"]);
const MAX_BYTES = 2_000_000;

const body = async (req: Request): Promise<Record<string, unknown> | null> => {
  try { const v = await req.json(); return v && typeof v === "object" ? v as Record<string, unknown> : null; } catch { return null; }
};

export async function handleAccountRoutes(req: Request, pathname: string): Promise<Response | null> {
  if (!pathname.startsWith("/api/auth/") && !pathname.startsWith("/api/me/")) return null;
  try {
    if (pathname === "/api/auth/login") {
      if (req.method !== "POST") return error("Use POST", 405);
      const b = await body(req);
      const r = await login(b?.identifier, b?.password);
      return r.ok ? json({ token: r.token, user: r.user, created: r.created }) : error(r.error, r.status);
    }

    const user = await userFromRequest(req);
    if (!user) return error("Please sign in again.", 401);

    if (pathname === "/api/auth/logout") {
      if (req.method !== "POST") return error("Use POST", 405);
      await logout(req);
      return json({ ok: true });
    }
    if (pathname === "/api/auth/me") return json({ user });

    const db = await getDb();
    if (pathname === "/api/me/data" && req.method === "GET") {
      const rows = await db.run("SELECT key, value, updated_at FROM user_data WHERE user_id = ?", [user.id]);
      const data: Record<string, unknown> = {};
      for (const r of rows) { try { data[String(r.key)] = JSON.parse(String(r.value)); } catch { /* skip a corrupt document */ } }
      return json({ data });
    }

    const m = /^\/api\/me\/data\/([a-z]+)$/.exec(pathname);
    if (m) {
      const key = m[1];
      if (!KEYS.has(key)) return error("Unknown key", 404);
      if (req.method === "GET") {
        const rows = await db.run("SELECT value FROM user_data WHERE user_id = ? AND key = ?", [user.id, key]);
        return json({ value: rows.length ? JSON.parse(String(rows[0].value)) : null });
      }
      if (req.method === "PUT") {
        const text = await req.text();
        if (text.length > MAX_BYTES) return error("Too large", 413);
        let value: unknown;
        try { value = JSON.parse(text)?.value; } catch { return error("Invalid JSON"); }
        if (value === undefined) return error("Missing value");
        await db.run(
          "INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
          [user.id, key, JSON.stringify(value), Date.now()],
        );
        return json({ ok: true });
      }
      return error("Method not allowed", 405);
    }
    return json({ error: "Route not found", path: pathname }, 404);
  } catch (err) {
    console.error("Account error:", err);
    const msg = String(err instanceof Error ? err.message : err);
    return error(msg.startsWith("Database is not configured") ? msg : "Something went wrong. Try again.", msg.startsWith("Database is not configured") ? 503 : 500);
  }
}