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

async function push(key: DocKey, value: unknown, whole = false): Promise<void> {
  const who = getAuth()?.user.id;
  if (!who) return;
  const merge = SHARED.has(key) && !whole;
  const r = await authFetch(`/api/me/data/${key}${merge ? '?merge=1' : ''}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }), keepalive: JSON.stringify(value).length < 60_000 });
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

export function saveDoc(key: DocKey, value: unknown): void {
  written = AsyncStorage.setItem(localKey(key), JSON.stringify(value)).catch(() => {});
  if (!getAuth()) return;
  const old = pending.get(key);
  if (old) { old.value = value; return; }
  const entry = { value, timer: setTimeout(() => { pending.delete(key); void push(key, entry.value).catch(() => {}); }, DELAY[key] ?? 1_500) };
  pending.set(key, entry);
}

/** True while a change on this device has not been sent yet (so a server copy must not replace it). */
export const hasPending = (key: DocKey) => pending.has(key);

/** Sends anything still waiting (before sign-out, or when the page is closing). */
export async function flushDocs(): Promise<void> {
  const items = [...pending.entries()];
  pending.clear();
  await Promise.all([written, ...items.map(([k, p]) => { clearTimeout(p.timer); return push(k, p.value).catch(() => {}); })]);
}
onBeforeSignOut(flushDocs);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pagehide', () => { void flushDocs(); });
  window.addEventListener('beforeunload', () => { void flushDocs(); });
}