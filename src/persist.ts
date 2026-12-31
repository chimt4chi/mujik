/**
 * Where a signed-in listener's data lives: the database is the source of truth, and the device keeps a copy so the app still
 * opens offline and changes are never lost on a bad connection. Each user has their own local copy.
 *
 *   loadDoc(key)        -> the saved value (server first, device copy as fallback), or null when there is none
 *   saveDoc(key, value) -> saved on the device at once, sent to the server a moment later
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authFetch, getAuth, onBeforeSignOut } from './auth';

export type DocKey = 'favs' | 'playlists' | 'history' | 'prefs' | 'session' | 'taste';
/** Logs that every device adds to: the server puts them together instead of keeping the last one it was sent. */
const SHARED = new Set<DocKey>(['history', 'taste']);
const merged = new Map<DocKey, (value: unknown) => void>();
/** `fn` gets the whole log when other devices had added something to it. */
export const onMerged = (key: DocKey, fn: (value: unknown) => void) => { merged.set(key, fn); };
/** Where these were kept before accounts existed (adopted by the first listener who signs in on a device). */
const LEGACY: Record<DocKey, string> = { favs: 'mujik.favs', playlists: 'mujik.playlists', history: 'mujik.history', prefs: 'mujik.prefs', session: 'mujik.session', taste: 'mujik.taste' };

const localKey = (key: DocKey) => `mujik.u.${getAuth()?.user.id ?? 'anon'}.${key}`;
const readLocal = async (k: string) => { try { const v = await AsyncStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };

const pending = new Map<DocKey, { value: unknown; timer: ReturnType<typeof setTimeout> }>();
/** How long a change waits before it is sent. A newer value replaces the waiting one (it does not restart the clock), so a value that changes constantly, like the playback position, is sent at most this often. */
const DELAY: Partial<Record<DocKey, number>> = { session: 15_000, history: 4_000, taste: 8_000 };

const SMALL = 15_000; // letters; up to four bytes each
/** The browser finishes a small request even after the page has closed, but refuses a large one outright. Its limit is in bytes, for all that are on their way together. */
const put = (path: string, value: unknown) => {
  const body = JSON.stringify({ value }), send = (keepalive: boolean) => authFetch(`/api/me/data/${path}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body, keepalive });
  return body.length < SMALL ? send(true).catch(() => send(false)) : send(false);
};

async function push(key: DocKey, value: unknown, whole = false): Promise<void> {
  const who = getAuth()?.user.id;
  if (!who) return;
  const merge = SHARED.has(key) && !whole;
  const r = await put(`${key}${merge ? '?merge=1' : ''}`, value);
  if (r.status >= 500) throw new Error(`Not saved: ${r.status}`);
  if (!merge || !r.ok) return;
  const { value: all } = await r.json();
  if (!all || pending.has(key) || getAuth()?.user.id !== who) return; // changed again meanwhile: the next answer has it all
  AsyncStorage.setItem(localKey(key), JSON.stringify(all)).catch(() => {});
  merged.get(key)?.(all);
}

/** Replaces a document everywhere, also what other devices added to it. */
export function clearDoc(key: DocKey, value: unknown): void {
  AsyncStorage.setItem(localKey(key), JSON.stringify(value)).catch(() => {});
  const old = pending.get(key);
  if (old) { clearTimeout(old.timer); pending.delete(key); }
  void push(key, value, true).catch(() => {});
}

/** The player's state says when it was saved: the device's own is newer when the app closed before it was sent. */
const newer = (key: DocKey, mine: any, theirs: any) => key === 'session' && (Number(mine?.at) || 0) > (Number(theirs?.at) || 0);
/** The latest change is on this device once this is done. */
let written: Promise<void> = Promise.resolve();

/** The copy on this device, for what must be on screen at once. */
export const localDoc = <T>(key: DocKey): Promise<T | null> => readLocal(localKey(key));

export async function loadDoc<T>(key: DocKey): Promise<T | null> {
  const value = await loadSaved<T>(key);
  if (key !== 'favs') return value;
  const l = likes();
  await l.read;
  if (!Object.keys(l.todo).length) return value;
  sendLikes(0); // what an earlier start could not send
  return withLikes(value, l.todo) as T;
}
async function loadSaved<T>(key: DocKey): Promise<T | null> {
  const local = await readLocal(localKey(key));
  if (!getAuth()) return local;
  try {
    const r = await authFetch(`/api/me/data/${key}`);
    if (r.ok) {
      const { value } = await r.json();
      if (local && newer(key, local, value)) { void push(key, local).catch(() => {}); return local; }
      if (value !== null && value !== undefined) { AsyncStorage.setItem(localKey(key), JSON.stringify(value)).catch(() => {}); return value as T; }
      // Nothing on the server yet: first sign-in. Adopt what this device already had (this user's copy, else the pre-accounts one).
      let seed = local;
      if (seed === null) { seed = await readLocal(LEGACY[key]); if (seed !== null) AsyncStorage.removeItem(LEGACY[key]).catch(() => {}); }
      if (seed !== null) { AsyncStorage.setItem(localKey(key), JSON.stringify(seed)).catch(() => {}); void push(key, seed).catch(() => {}); }
      return seed as T | null;
    }
  } catch { /* offline: use the device copy */ }
  return local;
}

function wait(key: DocKey, value: unknown, ms: number): void {
  const who = getAuth()?.user.id;
  const entry = { value, timer: setTimeout(() => {
    pending.delete(key);
    // not saved: again a little later, unless there is something newer by then
    void push(key, entry.value).catch(() => { if (!pending.has(key) && who && getAuth()?.user.id === who) wait(key, entry.value, 30_000); });
  }, ms) };
  pending.set(key, entry);
}
export function saveDoc(key: DocKey, value: unknown): void {
  written = AsyncStorage.setItem(localKey(key), JSON.stringify(value)).catch(() => {});
  if (!getAuth()) return;
  const old = pending.get(key);
  if (old) { old.value = value; return; }
  wait(key, value, DELAY[key] ?? 1_500);
}

/* ---------- Liked songs ----------
 * The list grows to hundreds of songs and several devices change it, so what is kept until it has arrived is the change itself, not the
 * list as this device knows it: a like is put into the list that the server has by then. One that could not be sent waits on the device,
 * also through a restart. */
type Song = { id: string };
type Changes = Record<string, { /** missing: no longer liked */ add?: Song }>;
type Likes = { key: string; todo: Changes; /** what an earlier start left behind is in `todo` */ read: Promise<void>; sending?: Promise<void>; timer?: ReturnType<typeof setTimeout>; wait: number };
let mine: Likes | undefined;
function likes(): Likes {
  const key = localKey('favs');
  if (mine?.key === key) return mine;
  clearTimeout(mine?.timer);
  const l: Likes = { key, todo: {}, wait: 5000, read: Promise.resolve() };
  l.read = readLocal(key + '.todo').then((left: Changes | null) => { l.todo = { ...left, ...l.todo }; });
  return (mine = l);
}
const withLikes = (list: unknown, todo: Changes): Song[] => {
  const all = Array.isArray(list) ? list as Song[] : [], have = new Set(all.map((t) => t.id));
  return [...all.filter((t) => !todo[t.id] || todo[t.id].add), ...Object.entries(todo).flatMap(([id, c]) => (c.add && !have.has(id) ? [c.add] : []))];
};
const keepTodo = (l: Likes) => (Object.keys(l.todo).length ? AsyncStorage.setItem(l.key + '.todo', JSON.stringify(l.todo)) : AsyncStorage.removeItem(l.key + '.todo')).catch(() => {});

/** A song was liked, or is not any more. */
export function saveLike(t: Song, liked: boolean): void {
  const l = likes(), change = liked ? { add: t } : {};
  l.todo = { ...l.todo, [t.id]: change };
  // one after the other, so that no change is written over another
  written = written.then(async () => {
    await l.read;
    await keepTodo(l);
    await AsyncStorage.setItem(l.key, JSON.stringify(withLikes(await readLocal(l.key), { [t.id]: change })));
    if (!getAuth()) { l.todo = {}; await keepTodo(l); } // nobody is signed in: the device has the only copy
  }).catch(() => {});
  if (getAuth()) sendLikes(800);
}
const noAnswer = () => new Promise<never>((_, no) => { setTimeout(() => no(new Error('No answer')), 40_000); });
function sendLikes(wait: number): Promise<void> {
  const l = likes();
  clearTimeout(l.timer);
  if (wait) { l.timer = setTimeout(() => { void sendLikes(0); }, wait); return Promise.resolve(); }
  return (l.sending ??= Promise.race([noAnswer(), (async () => {
    await l.read;
    const sent = l.todo;
    if (!Object.keys(sent).length || !getAuth()) return;
    const r = await authFetch('/api/me/data/favs');
    if (!r.ok) throw new Error(`Likes ${r.status}`);
    const all = withLikes((await r.json()).value ?? await readLocal(l.key), sent);
    if (likes() !== l) return; // somebody else has signed in
    const done = await put('favs', all);
    if (!done.ok) throw new Error(`Likes ${done.status}`);
    l.todo = Object.fromEntries(Object.entries(l.todo).filter(([id, c]) => sent[id] !== c));
    l.wait = 5000;
    await keepTodo(l);
    if (likes() !== l) return;
    const now = withLikes(all, l.todo);
    await AsyncStorage.setItem(l.key, JSON.stringify(now)).catch(() => {});
    merged.get('favs')?.(now);
  })()]).catch(() => { l.wait = Math.min(300_000, l.wait * 2); }).finally(() => {
    l.sending = undefined;
    if (mine === l && Object.keys(l.todo).length && getAuth()) sendLikes(l.wait);
  }));
}

/** True while a change on this device has not been sent yet (so a server copy must not replace it). */
export const hasPending = (key: DocKey) => (key === 'favs' ? Object.keys(likes().todo).length > 0 : pending.has(key));

/** Sends anything still waiting (before sign-out, or when the page is closing). */
export async function flushDocs(): Promise<void> {
  const items = [...pending.entries()];
  pending.clear();
  await Promise.all([written, sendLikes(0), ...items.map(([k, p]) => { clearTimeout(p.timer); return push(k, p.value).catch(() => {}); })]);
}
onBeforeSignOut(flushDocs);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('online', () => { if (hasPending('favs')) void sendLikes(0); });
  window.addEventListener('pagehide', () => { void flushDocs(); });
  window.addEventListener('beforeunload', () => { void flushDocs(); });
}