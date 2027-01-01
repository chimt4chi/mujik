/**
 * Account routes
 *   POST /api/auth/login        { identifier, password } -> { token, user }   (creates the account on first use)
 *   GET  /api/auth/info         -> { note, signups }   what the sign-in page says
 *   POST /api/auth/logout
 *   GET  /api/auth/me
 *   GET  /api/me/data           every saved document of the signed-in user
 *   GET|PUT /api/me/data/:key   one document (liked songs, playlists, history, taste, queue)
 *   POST /api/me/devices        { id, name, state, ... } -> { devices, commands, versions, ... } (see services/devices.ts)
 *   POST /api/me/command        { to, cmd } -> pass a playback command on to another device
 *   GET|POST /api/me/reports    the listener's own bug reports; send one, or a crash log
 *   POST /api/me/downloads      { app, version, device } -> notes that the listener downloaded an app
 *   GET  /api/downloads         for the developer, signed (scripts/downloads.mjs): who downloaded what
 *   GET|POST /api/bugs          for the developer, signed (scripts/bugs.mjs): read the reports; { ids, status, version } closes them
 */
import { error, json } from "../helpers/response.ts";
import { getDb } from "../db/index.ts";
import { login, logout, userFromRequest } from "../services/auth.ts";
import { command, report } from "../services/devices.ts";
import { settings, signInNote } from "../services/settings.ts";
import { merge } from "../services/logs.ts";
import { addReport, closeReports, listReports, myReports, signedByOwner } from "../services/bugs.ts";
import { addDownload, listDownloads } from "../services/downloads.ts";

/** The documents a listener can store. */
const KEYS = new Set(["favs", "playlists", "history", "prefs", "session", "taste"]);
const MAX_BYTES = 2_000_000;
const DEVICE_ID = /^[a-z0-9]{6,40}$/;

const body = async (req: Request): Promise<Record<string, unknown> | null> => {
  try { const v = await req.json(); return v && typeof v === "object" ? v as Record<string, unknown> : null; } catch { return null; }
};

export async function handleAccountRoutes(req: Request, pathname: string): Promise<Response | null> {
  if (!pathname.startsWith("/api/auth/") && !pathname.startsWith("/api/me/") && pathname !== "/api/bugs" && pathname !== "/api/downloads") return null;
  try {
    if (pathname === "/api/downloads") {
      if (req.method !== "GET" || !(await signedByOwner(req, ""))) return error("Not allowed", 403);
      return json(await listDownloads());
    }
    if (pathname === "/api/bugs") {
      const raw = req.method === "GET" ? "" : await req.text();
      if (!(await signedByOwner(req, raw))) return error("Not allowed", 403);
      if (req.method === "GET") return json({ reports: await listReports(new URL(req.url).searchParams.get("status") ?? "open") });
      const b = JSON.parse(raw) as { ids?: unknown; status?: unknown; version?: unknown };
      const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 50) : [], status = b.status;
      if (!ids.length || (status !== "fixed" && status !== "dismissed" && status !== "open")) return error("Missing ids or status");
      return json({ closed: await closeReports(ids, status, String(b.version ?? "")) });
    }
    if (pathname === "/api/auth/info") { const s = await settings(); return json({ note: signInNote(s), signups: s.signups }); }
    if (pathname === "/api/auth/login") {
      if (req.method !== "POST") return error("Use POST", 405);
      const b = await body(req);
      const r = await login(b?.identifier, b?.password);
      return r.ok ? json({ token: r.token, user: r.user, created: r.created }) : error(r.error, r.status);
    }

    // Cross-device playback. These look the session up themselves, together with everything else they need.
    if (pathname === "/api/me/devices" && req.method === "POST") {
      const b = await body(req);
      const id = String(b?.id ?? "");
      if (!DEVICE_ID.test(id)) return error("Missing device id");
      const state = b?.state && typeof b.state === "object" ? b.state as Record<string, unknown> : null;
      const q = b?.queue as { v?: unknown; tracks?: unknown } | null | undefined;
      const queue = q && typeof q.v === "string" && Array.isArray(q.tracks) ? { v: q.v.slice(0, 60), tracks: q.tracks } : null;
      if (JSON.stringify(state).length > 20_000 || (queue && JSON.stringify(queue.tracks).length > 400_000)) return error("Too large", 413);
      const r = await report(req, {
        id, state, queue, name: String(b?.name ?? "Device").slice(0, 60),
        stops: b?.stops === true,
        have: Array.isArray(b?.have) ? b.have.map(String) : [],
        done: typeof b?.done === "number" ? b.done : undefined,
        mark: String(b?.mark ?? ""), wait: Number(b?.wait) || 0,
      });
      return r ? json(r) : error("Please sign in again.", 401);
    }
    if (pathname === "/api/me/command" && req.method === "POST") {
      const b = await body(req);
      const to = String(b?.to ?? "");
      const cmd = JSON.stringify(b?.cmd ?? null);
      if (!DEVICE_ID.test(to) || cmd === "null") return error("Missing device or command");
      if (cmd.length > 400_000) return error("Too large", 413);
      const r = await command(req, to, cmd);
      return r ? json({ ok: true, ...r }) : error("Please sign in again.", 401);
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
        let news = false; // did other devices add something this one does not have?
        if (new URL(req.url).searchParams.has("merge")) {
          const rows = await db.run("SELECT value FROM user_data WHERE user_id = ? AND key = ?", [user.id, key]);
          if (rows.length) { try { ({ value, news } = merge(value, JSON.parse(String(rows[0].value)))); } catch { /* a corrupt document is replaced */ } }
        }
        await db.run(
          "INSERT INTO user_data (user_id, key, value, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
          [user.id, key, JSON.stringify(value), Date.now()],
        );
        return json({ ok: true, ...(news ? { value } : {}) });
      }
      return error("Method not allowed", 405);
    }
    if (pathname === "/api/me/reports") {
      if (req.method === "GET") return json({ reports: await myReports(user.id) });
      if (req.method !== "POST") return error("Method not allowed", 405);
      const b = await body(req);
      if (!b || typeof b.text !== "string" || !b.text.trim()) return error("Missing text");
      const id = await addReport(user.id, b);
      return id ? json({ id }) : error("Too many reports today", 429);
    }
    if (pathname === "/api/me/downloads") {
      if (req.method !== "POST") return error("Method not allowed", 405);
      return json({ noted: await addDownload(user.id, (await body(req)) ?? {}) });
    }
    return json({ error: "Route not found", path: pathname }, 404);
  } catch (err) {
    console.error("Account error:", err);
    const msg = String(err instanceof Error ? err.message : err);
    return error(msg.startsWith("Database is not configured") ? msg : "Something went wrong. Try again.", msg.startsWith("Database is not configured") ? 503 : 500);
  }
}