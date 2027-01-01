/**
 * Cross-device playback: what each signed-in device is playing, its queue, and the button presses meant for it.
 *
 * A device reports itself and gets in return what the others play, and the commands for it. While somebody is controlling another
 * device both of them ask with `wait`: the request then stays open until there is news, so that a press arrives at once. Open requests
 * use up the hosting plan's hours, which is why devices only do that for as long as it is of use (see src/connect.tsx).
 *
 * Everything for one report goes to the database in a single trip.
 */
import { Arg, Row, Stmt, getDb } from "../db/index.ts";
import { bearerHash, IS_CUT, REFUSED } from "./auth.ts";
import { heldOpen } from "./load.ts";

/** A device that has not checked in for this long is treated as gone (a phone with the screen off checks in only now and then). */
const ONLINE_MS = 90_000;
const MAX_WAIT = 22_000;
/** How often an open request looks for news from another server; news that comes in through this one ends it at once. */
const LOOK_EVERY = 300;
/** A late button press (the device was asleep) would pause or skip what was started since. */
const LATE = 8_000, LATE_HANDOVER = 30_000;

/** The session's user, as the first two arguments of every statement: the token's hash and the time now. */
const ME = "(SELECT user_id FROM sessions WHERE token_hash = ?1 AND expires_at > ?2)";
const FROM_ME = "FROM sessions WHERE token_hash = ?1 AND expires_at > ?2";
const HANDOVERS = ["transfer", "handoff"];

/** The owner can cut off a listener's music, or everybody's. Their apps get this error for it and do not play. One
 * from before that knew it (`stops` is missing) would play for a moment each time: it is signed out, and cannot sign in (services/auth.ts). */
const PAUSE = '{"type":"pause"}';
/** A device that got a command reports again at once: one that is slow to pause must not go round in circles. */
const ROUND_MS = 5_000, ROUNDS = 10;
const told = new Map<string, { from: number; n: number }>();
function circling(id: string, now: number): boolean {
  const t = told.get(id);
  if (t && now - t.from < ROUND_MS) return ++t.n > ROUNDS;
  if (told.size > 5000) told.clear();
  told.set(id, { from: now, n: 1 });
  return false;
}
/** The owner starts a listener's music again. The apps only know a button that turns it on or off, so it is not for one that plays. */
const START = '{"type":"toggle","start":true}', LATE_START = 60_000;
export async function start(user: string, device: string): Promise<boolean> {
  const now = Date.now();
  const [, , added] = await (await getDb()).batch([
    ["DELETE FROM cuts WHERE user_id = ?", [user]],
    ["DELETE FROM device_commands WHERE user_id = ? AND (body = ? OR (body = ? AND device_id = ?))", [user, START, PAUSE, device]],
    ["INSERT INTO device_commands (user_id, device_id, body, created_at) SELECT user_id, device_id, ?, ? FROM devices WHERE user_id = ? AND device_id = ? AND seen_at > ? RETURNING id", [START, now, user, device, now - ONLINE_MS]],
  ]);
  wake(user);
  return !!added.length;
}

/** Pauses what plays now: on the devices of one listener, or on all of them. */
export async function silence(user?: string): Promise<void> {
  const now = Date.now();
  const only = user ? " AND user_id = ?" : "", who = user ? [user] : [];
  await (await getDb()).batch([
    [`DELETE FROM device_commands WHERE body = ?${only}`, [START, ...who]],
    [`INSERT INTO device_commands (user_id, device_id, body, created_at) SELECT user_id, device_id, ?, ? FROM devices WHERE seen_at > ?${only}`, [PAUSE, now, now - ONLINE_MS, ...who]],
  ]);
  if (user) wake(user); else for (const u of waiting.keys()) wake(u);
}

type Waiter = { /** look for news now */ look: () => void; /** nobody listens any more */ end: () => void };
const waiting = new Map<string, Map<string, Waiter>>(); // the open requests, by user and device
const wake = (user: string, except = "") => waiting.get(user)?.forEach((w, device) => { if (device !== except) w.look(); });

export type Report = {
  id: string;
  name: string;
  state: Record<string, unknown> | null;
  /** The queue, when it changed. */
  queue?: { v: string; tracks: unknown[] } | null;
  /** It does not play when the server refuses. */
  stops: boolean;
  /** The versions of the others' queues that this device has. */
  have: string[];
  /** The last command it carried out. Older apps leave this out: they get each command once. */
  done?: number;
  /** What the last answer was based on, and how long to wait for something else (ms). */
  mark: string;
  wait: number;
};

const parse = (v: unknown) => { try { return JSON.parse(String(v)); } catch { return null; } };

/** Null when the session is not valid. */
export async function report(req: Request, r: Report): Promise<Record<string, unknown> | null> {
  const token = await bearerHash(req);
  if (!token) return null;
  const db = await getDb();
  const old = r.done === undefined;
  const have = r.have.slice(0, 12);
  // changes with everything worth telling the others at once, which the position is not
  const sig = String(r.state?.n ?? `${r.state?.title ?? ""}|${r.state?.playing ?? ""}`).slice(0, 300);

  const news = (now: number): Stmt[] => [
    [`SELECT d.device_id, d.name, d.state, d.seen_at, l.queue_v, CASE WHEN l.queue_v IN (${have.map((_, i) => `?${i + 5}`).join(", ") || "''"}) THEN NULL ELSE l.queue END AS queue
      FROM devices d LEFT JOIN device_live l ON l.user_id = d.user_id AND l.device_id = d.device_id
      WHERE d.user_id = ${ME} AND d.device_id <> ?3 AND d.seen_at > ?4`, [token, now, r.id, now - ONLINE_MS, ...have]],
    old
      ? [`DELETE FROM device_commands WHERE user_id = ${ME} AND device_id = ?3 RETURNING id, body, created_at`, [token, now, r.id]]
      : [`SELECT id, body, created_at FROM device_commands WHERE user_id = ${ME} AND device_id = ?3 AND id > ?4 ORDER BY id`, [token, now, r.id, r.done!]],
    [`SELECT key, updated_at FROM user_data WHERE user_id = ${ME} AND key IN ('favs', 'playlists')`, [token, now]],
    look(now),
  ];
  const look = (now: number): Stmt => [
    `SELECT (SELECT group_concat(x) FROM (SELECT d.device_id || ':' || COALESCE(l.sig, '') AS x FROM devices d LEFT JOIN device_live l ON l.user_id = d.user_id AND l.device_id = d.device_id
        WHERE d.user_id = ${ME} AND d.device_id <> ?3 AND d.seen_at > ?4 ORDER BY d.device_id)) AS others,
      (SELECT group_concat(x) FROM (SELECT key || updated_at AS x FROM user_data WHERE user_id = ${ME} AND key IN ('favs', 'playlists') ORDER BY key)) AS docs,
      (SELECT max(id) FROM device_commands WHERE user_id = ${ME} AND device_id = ?3) AS command,
      (SELECT ${IS_CUT} ${FROM_ME}) AS cut`,
    [token, now, r.id, now - ONLINE_MS],
  ];
  const markOf = (x: Row) => `${x.others ?? ""}#${x.docs ?? ""}${x.cut ? "#" : ""}`;
  const pressed = (x: Row) => Number(x.command ?? 0) > (r.done ?? 0);

  let now = Date.now();
  const on = !!(r.state?.playing || r.state?.busy), loud = on && !circling(r.id, now);
  const first: Stmt[] = [
    [`SELECT user_id, (SELECT sig FROM device_live l WHERE l.user_id = sessions.user_id AND l.device_id = ?3) AS sig ${FROM_ME}`, [token, now, r.id]],
    [`INSERT INTO devices (user_id, device_id, name, state, seen_at) SELECT user_id, ?3, ?4, ?5, ?2 ${FROM_ME}
      ON CONFLICT(user_id, device_id) DO UPDATE SET name = excluded.name, state = excluded.state, seen_at = excluded.seen_at`, [token, now, r.id, r.name, JSON.stringify(r.state)]],
    [`INSERT INTO device_live (user_id, device_id, sig, queue_v, queue) SELECT user_id, ?3, ?4, ?5, ?6 ${FROM_ME}
      ON CONFLICT(user_id, device_id) DO UPDATE SET sig = excluded.sig, queue_v = COALESCE(excluded.queue_v, queue_v), queue = COALESCE(excluded.queue, queue)`,
      [token, now, r.id, sig, r.queue?.v ?? null, r.queue ? JSON.stringify(r.queue.tracks) : null]],
    ...(r.done ? [[`DELETE FROM device_commands WHERE user_id = ${ME} AND device_id = ?3 AND id <= ?4`, [token, now, r.id, r.done]] as Stmt] : []),
    ...(loud ? [[`INSERT INTO device_commands (user_id, device_id, body, created_at) SELECT user_id, ?3, ?4, ?2 ${FROM_ME} AND ${IS_CUT}`, [token, now, r.id, PAUSE]] as Stmt] : []),
  ];
  const rows = await db.batch([...first, ...news(now)]);
  const user = rows[0][0]?.user_id;
  if (!user) return null;
  const me = String(user);
  waiting.get(me)?.get(r.id)?.end(); // the device asked anew
  if (rows[0][0].sig !== sig) wake(me, r.id);
  let [others, commands, docs, [at]] = rows.slice(first.length);
  const out = async () => {
    await db.batch([["DELETE FROM sessions WHERE token_hash = ?", [token]],
      ...["devices", "device_live", "device_commands"].map((t): Stmt => [`DELETE FROM ${t} WHERE user_id = ? AND device_id = ?`, [me, r.id]])]);
    return null;
  };
  if (at.cut && !r.stops) return out();

  if (r.wait > 0 && !commands.length && markOf(at) === r.mark) {
    const from = Date.now(), until = now + Math.min(MAX_WAIT, r.wait);
    const mine = waiting.get(me) ?? new Map<string, Waiter>();
    waiting.set(me, mine);
    let over = false, go = () => {};
    const self: Waiter = { look: () => go(), end: () => { over = true; go(); } };
    mine.set(r.id, self);
    try {
      while (Date.now() < until) {
        await new Promise<void>((done) => { const t = setTimeout(done, LOOK_EVERY); go = () => { clearTimeout(t); done(); }; });
        if (over) break;
        const [x] = await db.run(...look(Date.now()));
        if (!pressed(x) && markOf(x) === r.mark) continue;
        [others, commands, docs, [at]] = await db.batch(news(Date.now()));
        break;
      }
    } finally {
      heldOpen(req, Date.now() - from);
      if (mine.get(r.id) === self) mine.delete(r.id);
      if (!mine.size && waiting.get(me) === mine) waiting.delete(me);
    }
  }

  if (at.cut && !r.stops) return out(); // while the request was open
  now = Date.now(); // the ages below are those at the moment of answering, however long this request was open
  const all = commands.map((c) => ({ id: Number(c.id), cmd: parse(c.body), age: now - Number(c.created_at) })).sort((a, b) => a.id - b.id);
  const timely = all.filter(({ cmd, age }) => cmd && (cmd.start ? !on && r.state?.title && age < LATE_START : age < (HANDOVERS.includes(cmd.type) ? LATE_HANDOVER : LATE)))
    .map((c) => (c.cmd.start ? { ...c, cmd: { type: "toggle" } } : c));
  return {
    devices: others.map((d) => ({
      id: d.device_id, name: d.name, state: parse(d.state), age: now - Number(d.seen_at),
      ...(!old && d.queue ? { queue: { v: d.queue_v, tracks: parse(d.queue) ?? [] } } : {}),
    })),
    commands: timely.map(({ id, cmd }) => (old ? cmd : { id, cmd })),
    versions: Object.fromEntries(docs.map((v) => [String(v.key), Number(v.updated_at)])),
    ...(at.cut ? { error: REFUSED } : {}),
    ...(old ? {} : { mark: markOf(at), done: all.length ? all[all.length - 1].id : r.done }),
  };
}

/** Passes a command on to another device. Null when the session is not valid. */
export async function command(req: Request, to: string, cmd: string): Promise<{ id: number } | null> {
  const token = await bearerHash(req);
  if (!token) return null;
  const now = Date.now();
  const args: Arg[] = [token, now];
  const [added] = await (await getDb()).batch([
    [`INSERT INTO device_commands (user_id, device_id, body, created_at) SELECT user_id, ?3, ?4, ?2 ${FROM_ME} RETURNING id, user_id`, [...args, to, cmd]],
    [`DELETE FROM device_commands WHERE user_id = ${ME} AND created_at < ?3`, [...args, now - 2 * LATE_HANDOVER]], // for devices that never came back
  ]);
  if (!added.length) return null;
  wake(String(added[0].user_id));
  return { id: Number(added[0].id) };
}
