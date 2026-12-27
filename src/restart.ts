/** Restarting the app into an update without losing the song: its place is kept first, and it goes on by itself if it was playing. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { flushDocs } from './persist';

const KEY = 'mujik.restart';
let keep = (): { playing: boolean } => ({ playing: false });
/** From the store: saves the queue and the spot, and says whether music plays. */
export const beforeRestart = (fn: typeof keep) => { keep = fn; };

export async function restart(reload: () => Promise<void>): Promise<void> {
  const { playing } = keep();
  // on the device for sure; the server gets it too unless the connection is slow
  await Promise.race([flushDocs(), new Promise((done) => setTimeout(done, 2000))]);
  await AsyncStorage.setItem(KEY, JSON.stringify({ at: Date.now(), playing })).catch(() => {});
  await reload();
}
/** Whether music was playing when the app restarted itself just now. Says so once. */
export async function wasPlaying(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    if (!v) return false;
    await AsyncStorage.removeItem(KEY);
    const { at, playing } = JSON.parse(v);
    return !!playing && Date.now() - at < 60_000;
  } catch { return false; }
}
