/**
 * Database access, runtime-neutral (Deno, Node, Vercel functions).
 *
 * - Production: Turso (libSQL, SQLite-compatible) over its HTTP API. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.
 * - Development: a local SQLite file (node:sqlite) when TURSO_DATABASE_URL is not set. Path: MUJIK_DB_FILE or ./data/mujik.db.
 *
 * Only plain SQL goes through `Db`, so both back ends behave the same.
 */
export type Row = Record<string, string | number | null>;
export type Arg = string | number | null;
export type Stmt = [sql: string, args?: Arg[]];
export interface Db {
  run(sql: string, args?: Arg[]): Promise<Row[]>;
  /** Several statements, one after another, in a single trip to the database. */
  batch(stmts: Stmt[]): Promise<Row[][]>;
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
  `CREATE INDEX IF NOT EXISTS device_commands_to ON device_commands(user_id, device_id)`,
  // What the other devices are told at once: a signature that changes with it, and the queue (apart from `devices`, which is read all the time).
  `CREATE TABLE IF NOT EXISTS device_live (
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     device_id TEXT NOT NULL,
     sig TEXT NOT NULL,
     queue_v TEXT,
     queue TEXT,
     PRIMARY KEY (user_id, device_id)
   )`,
  // Bugs reported in the app, and crashes it noticed itself (`sig` tells the same crash; `times` counts it).
  `CREATE TABLE IF NOT EXISTS reports (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     kind TEXT NOT NULL,
     sig TEXT NOT NULL DEFAULT '',
     area TEXT NOT NULL DEFAULT '',
     text TEXT NOT NULL,
     log TEXT NOT NULL,
     version TEXT NOT NULL,
     platform TEXT NOT NULL,
     times INTEGER NOT NULL DEFAULT 1,
     status TEXT NOT NULL DEFAULT 'open',
     fixed_in TEXT,
     created_at INTEGER NOT NULL,
     seen_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS reports_open ON reports(status, seen_at)`,
  `CREATE INDEX IF NOT EXISTS reports_user ON reports(user_id, created_at)`,
  // Downloads of the installable apps, by account (a TV gets the same file as an Android phone).
  `CREATE TABLE IF NOT EXISTS app_downloads (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     app TEXT NOT NULL,
     version TEXT NOT NULL,
     device TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS app_downloads_user ON app_downloads(user_id, created_at)`,
  // How often each listener used the voice screen's services today, and ('' as the listener) everybody together.
  `CREATE TABLE IF NOT EXISTS voice_uses (
     day INTEGER NOT NULL,
     user_id TEXT NOT NULL,
     what TEXT NOT NULL,
     n INTEGER NOT NULL,
     PRIMARY KEY (day, user_id, what)
   )`,
  // What the lines of a song mean, and their heavy words (services/meaning.ts), under a hash of the text.
  `CREATE TABLE IF NOT EXISTS line_notes (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  // The owner's dashboard: what was changed there for everybody and for one account, and which browsers may open it (hashes only).
  `CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL,
     updated_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS account_rules (
     user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     blocked_at INTEGER,
     own_password INTEGER NOT NULL DEFAULT 0
   )`,
  // listeners whose music the owner has cut off
  `CREATE TABLE IF NOT EXISTS cuts (
     user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS admin_keys (
     hash TEXT PRIMARY KEY,
     kind TEXT NOT NULL,
     name TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   )`,
  // Requests to the server in five-minute buckets, by what they were for (services/load.ts).
  `CREATE TABLE IF NOT EXISTS server_load (
     bucket INTEGER NOT NULL,
     area TEXT NOT NULL,
     requests INTEGER NOT NULL,
     errors INTEGER NOT NULL,
     total_ms INTEGER NOT NULL,
     max_ms INTEGER NOT NULL,
     PRIMARY KEY (bucket, area)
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
  const batch = async (stmts: Stmt[]): Promise<Row[][]> => {
    const res = await fetch(`${base}/v2/pipeline`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ requests: [...stmts.map(([sql, args = []]) => ({ type: "execute", stmt: { sql, args: args.map(toTursoArg) } })), { type: "close" }] }),
    });
    if (!res.ok) throw new Error(`Database error ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const results = (await res.json()).results ?? [];
    return stmts.map((_, k) => {
      const one = results[k];
      if (one?.type !== "ok") throw new Error(`Database error: ${one?.error?.message ?? "unknown"}`);
      const result = one.response?.result;
      const cols: string[] = (result?.cols ?? []).map((c: { name: string }) => c.name);
      return (result?.rows ?? []).map((r: { type: string; value?: string }[]) => Object.fromEntries(cols.map((c, i) => [c, fromTursoValue(r[i])])));
    });
  };
  return { batch, run: async (sql, args) => (await batch([[sql, args]]))[0] };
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
  const run = async (sql: string, args: Arg[] = []) => sqlite.prepare(sql).all(...args) as Row[];
  return { run, batch: async (stmts) => { const out: Row[][] = []; for (const [sql, args] of stmts) out.push(await run(sql, args)); return out; } };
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
    await db.batch(SCHEMA.map((sql) => [sql]));
    return db;
  })();
  // A failed start (bad URL, network) must not be remembered forever.
  ready.catch(() => { ready = null; });
  return ready;
}