/**
 * Database access, runtime-neutral (Deno, Node, Vercel functions).
 *
 * - Production: Turso (libSQL, SQLite-compatible) over its HTTP API. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.
 * - Development: a local SQLite file (node:sqlite) when TURSO_DATABASE_URL is not set. Path: MUJIK_DB_FILE or ./data/mujik.db.
 *
 * Only plain SQL goes through `Db.run`, so both back ends behave the same.
 */
export type Row = Record<string, string | number | null>;
export type Arg = string | number | null;
export interface Db {
  run(sql: string, args?: Arg[]): Promise<Row[]>;
}

/** Environment variable on Deno or Node. */
export function env(name: string): string | undefined {
  const g = globalThis as any;
  try { const v = g.Deno?.env?.get?.(name); if (v !== undefined) return v; } catch { /* env permission not granted */ }
  return g.process?.env?.[name];
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     email TEXT UNIQUE,
     phone TEXT UNIQUE,
     password_hash TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  // Everything a listener keeps (liked songs, playlists, history, taste, queue) as one JSON document per key.
  `CREATE TABLE IF NOT EXISTS user_data (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     key TEXT NOT NULL,
     value TEXT NOT NULL,
     updated_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, key)
   )`,
  // Signed-in devices and what each is playing (cross-device sync), plus commands waiting to be picked up.
  `CREATE TABLE IF NOT EXISTS devices (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     device_id TEXT NOT NULL,
     name TEXT NOT NULL,
     state TEXT NOT NULL,
     seen_at INTEGER NOT NULL,
     PRIMARY KEY (user_id, device_id)
   )`,
  `CREATE TABLE IF NOT EXISTS device_commands (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     device_id TEXT NOT NULL,
     body TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
];

/* ---------- Turso over HTTP (/v2/pipeline) ---------- */
function toTursoArg(a: Arg) {
  if (a === null) return { type: "null" };
  if (typeof a === "number") return Number.isInteger(a) ? { type: "integer", value: String(a) } : { type: "float", value: a };
  return { type: "text", value: a };
}
function fromTursoValue(v: { type: string; value?: string | number }): string | number | null {
  if (v.type === "null") return null;
  if (v.type === "integer") return Number(v.value);
  if (v.type === "float") return Number(v.value);
  return String(v.value ?? "");
}

function tursoDb(rawUrl: string, token: string | undefined): Db {
  const base = rawUrl.replace(/^libsql:\/\//, "https://").replace(/\/+$/, "");
  return {
    async run(sql, args = []) {
      const res = await fetch(`${base}/v2/pipeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql, args: args.map(toTursoArg) } }, { type: "close" }] }),
      });
      if (!res.ok) throw new Error(`Database error ${res.status}: ${(await res.text()).slice(0, 200)}`);
      const first = (await res.json()).results?.[0];
      if (first?.type === "error") throw new Error(`Database error: ${first.error?.message ?? "unknown"}`);
      const result = first?.response?.result;
      const cols: string[] = (result?.cols ?? []).map((c: { name: string }) => c.name);
      return (result?.rows ?? []).map((r: { type: string; value?: string }[]) => Object.fromEntries(cols.map((c, i) => [c, fromTursoValue(r[i])])));
    },
  };
}

/* ---------- Local SQLite file (development) ---------- */
async function localDb(): Promise<Db> {
  const path = env("MUJIK_DB_FILE") || "./data/mujik.db";
  // A literal specifier would make bundlers try to resolve it; production never gets here.
  const spec = "node:sqlite";
  const { DatabaseSync } = await import(/* @vite-ignore */ spec);
  if (path !== ":memory:") {
    const dir = path.replace(/[\\/][^\\/]*$/, "");
    if (dir && dir !== path) {
      const g = globalThis as any;
      if (g.Deno) await g.Deno.mkdir(dir, { recursive: true }).catch(() => {});
      else await (await import(/* @vite-ignore */ "node:fs" as string)).promises.mkdir(dir, { recursive: true });
    }
  }
  const sqlite = new DatabaseSync(path);
  sqlite.exec("PRAGMA foreign_keys = ON");
  return {
    run(sql, args = []) {
      return Promise.resolve(sqlite.prepare(sql).all(...args) as Row[]);
    },
  };
}

let ready: Promise<Db> | null = null;

/** The database, with the tables created on first use. */
export function getDb(): Promise<Db> {
  ready ??= (async () => {
    const url = env("TURSO_DATABASE_URL");
    let db: Db;
    if (url) db = tursoDb(url, env("TURSO_AUTH_TOKEN"));
    else if (env("VERCEL")) throw new Error("Database is not configured: set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the Vercel project settings.");
    else db = await localDb();
    for (const stmt of SCHEMA) await db.run(stmt);
    return db;
  })();
  // A failed start (bad URL, network) must not be remembered forever.
  ready.catch(() => { ready = null; });
  return ready;
}