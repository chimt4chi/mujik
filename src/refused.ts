/** The server can refuse to let this account play. What it says then is kept, so that a restart or a lost connection changes nothing. */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'mujik.refused.v1';
let why = '', heard = false;
const subs = new Set<() => void>(), tries = new Set<() => void>();
const set = (v: string) => { if (v === why) return; why = v; subs.forEach((f) => f()); };

/** The server's answer; '' when it has nothing against it. */
export const refused = () => why;
export function setRefused(v: string) {
  const news = v !== why || !heard;
  heard = true;
  if (news) (v ? AsyncStorage.setItem(KEY, v) : AsyncStorage.removeItem(KEY)).catch(() => {});
  set(v);
}
export const onRefused = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** Somebody tried to play all the same: a good moment to ask the server again. */
export const tried = () => tries.forEach((f) => f());
export const onTried = (f: () => void) => { tries.add(f); return () => { tries.delete(f); }; };

AsyncStorage.getItem(KEY).then((v) => { if (v && !heard) set(v); }).catch(() => {});
