/**
 * Where a signed-in listener's data lives: the database is the source of truth, and the device keeps a copy so the app still
 * opens offline and changes are never lost on a bad connection. Each user has their own local copy.
 *
 *   loadDoc(key)        -> the saved value (server first, device copy as fallback), or null when there is none
 *   saveDoc(key, value) -> saved on the device at once, sent to the server a moment later
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authFetch, getAuth, onBeforeSignOut } from './auth';

export type DocKey = 'favs' | 'playlists' | 'history' | 'prefs' | 'session';
/** Where these were kept before accounts existed (adopted by the first listener who signs in on a device). */
const LEGACY: Record<DocKey, string> = { favs: 'mujik.favs', playlists: 'mujik.playlists', history: 'mujik.history', prefs: 'mujik.prefs', session: 'mujik.session' };

const localKey = (key: DocKey) => `mujik.u.${getAuth()?.user.id ?? 'anon'}.${key}`;
const readLocal = async (k: string) => { try { const v = await AsyncStorage.getItem(k); return v ? JSON.parse(v) : null; } catch { return null; } };

const pending = new Map<DocKey, { value: unknown; timer: ReturnType<typeof setTimeout> }>();
/** How long a change waits before it is sent. A newer value replaces the waiting one (it does not restart the clock), so a value that changes constantly, like the playback position, is sent at most this often. */
const DELAY: Partial<Record<DocKey, number>> = { session: 15_000, history: 4_000 };

async function push(key: DocKey, value: unknown): Promise<void> {
  if (!getAuth()) return;
  await authFetch(`/api/me/data/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value }), keepalive: JSON.stringify(value).length < 60_000 });
}

export async function loadDoc<T>(key: DocKey): Promise<T | null> {
  const local = await readLocal(localKey(key));
  if (!getAuth()) return local;
  try {
    const r = await authFetch(`/api/me/data/${key}`);
    if (r.ok) {
      const { value } = await r.json();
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
  AsyncStorage.setItem(localKey(key), JSON.stringify(value)).catch(() => {});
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
  await Promise.all(items.map(([k, p]) => { clearTimeout(p.timer); return push(k, p.value).catch(() => {}); }));
}
onBeforeSignOut(flushDocs);
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('pagehide', () => { void flushDocs(); });
  window.addEventListener('beforeunload', () => { void flushDocs(); });
}