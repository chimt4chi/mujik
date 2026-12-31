/**
 * How busy the server is, for the owner's dashboard: requests, their time and failures in five-minute buckets, by what they were for.
 *
 * Apps ask often, so requests are added up in memory for a moment and written together, after the answers are out. No addresses,
 * accounts or search words are kept, only the counts.
 */
import { getDb, type Stmt } from "../db/index.ts";

const BUCKET_MS = 5 * 60_000, DAY = 86_400_000;
const FLUSH_MS = 2_000;

/** What a request is for: the first match counts. The dashboard has the names (admin-page.ts). */
const AREAS: [area: string, path: RegExp][] = [
  ["sync", /^\/api\/me\/(devices|command)$/],
  ["account", /^\/api\/(auth|me)\//],
  ["search", /^\/api\/(search|yt_search)(\/|$)/],
  ["play", /^\/api\/(stream|proxy|silence|music\/find)$/],
  ["lyrics", /^\/api\/lyrics(\/|$)/],
  ["voice", /^\/api\/voice(\/|$)/],
  ["alexa", /^\/api\/alexa(\/|$)/],
  ["updates", /^\/api\/(app|ota\/.*)$/],
  ["browse", /^\/(song|api\/(songs?|albums?|artists?|playlists?|related|chain|charts|moods|watch_playlist|trending|radio|song_radio|similar|top|track|feed))(\/|$)/],
];
export const areaOf = (path: string) => AREAS.find(([, re]) => re.test(path))?.[0] ?? "other";

type Sum = { bucket: number; area: string; requests: number; errors: number; ms: number; max: number };
let sums = new Map<string, Sum>();
let flushing = false, cleaned = 0;

/** Time a request was only held open to wait for news (services/devices.ts): that is not the server being slow. */
const held = new WeakMap<Request, number>();
export const heldOpen = (req: Request, ms: number) => { held.set(req, ms); };

/** On Vercel a function may be paused once it has answered, unless it says that something is still to be done. */
function later(work: Promise<void>) {
  const ctx = (globalThis as any)[Symbol.for("@vercel/request-context")]?.get?.();
  ctx?.waitUntil?.(work);
}

async function flush() {
  await new Promise((done) => setTimeout(done, FLUSH_MS));
  const now = Date.now(), all = [...sums.values()];
  sums = new Map();
  flushing = false;
  try {
    const stmts: Stmt[] = all.map((s) => [
      `INSERT INTO server_load (bucket, area, requests, errors, total_ms, max_ms) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT(bucket, area) DO UPDATE SET requests = requests + ?3, errors = errors + ?4, total_ms = total_ms + ?5, max_ms = MAX(max_ms, ?6)`,
      [s.bucket, s.area, s.requests, s.errors, s.ms, s.max],
    ]);
    if (now - cleaned > DAY / 24) { cleaned = now; stmts.push(["DELETE FROM server_load WHERE bucket < ?", [now - 2 * DAY]]); }
    await (await getDb()).batch(stmts);
  } catch (err) { console.error("Load not saved:", err); }
}

/** Counts one answered request. Never fails and never holds up the answer. */
export function countRequest(req: Request, path: string, status: number, took: number) {
  const bucket = Math.floor(Date.now() / BUCKET_MS) * BUCKET_MS, area = areaOf(path), key = `${bucket} ${area}`;
  const ms = Math.max(0, Math.round(took - (held.get(req) ?? 0)));
  const s = sums.get(key) ?? { bucket, area, requests: 0, errors: 0, ms: 0, max: 0 };
  s.requests++; s.ms += ms; s.max = Math.max(s.max, ms);
  if (status >= 500) s.errors++;
  sums.set(key, s);
  if (!flushing) { flushing = true; later(flush()); }
}

/** The last 24 hours: in time, and by what the requests were for. */
export async function load() {
  const now = Date.now(), since = now - DAY;
  const sum = "SUM(requests) AS requests, SUM(errors) AS errors, SUM(total_ms) AS ms, MAX(max_ms) AS max";
  const [buckets, areas] = await (await getDb()).batch([
    [`SELECT bucket AS at, ${sum} FROM server_load WHERE bucket > ? GROUP BY bucket ORDER BY bucket`, [since]],
    [`SELECT area, ${sum} FROM server_load WHERE bucket > ? GROUP BY area ORDER BY SUM(requests) DESC`, [since]],
  ]);
  return { now, buckets, areas };
}
