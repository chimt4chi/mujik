/** How far the song is. This changes a few times a second, so it is kept apart from the rest of the player (store.tsx): only what
 * shows it is drawn again, not every list and cover on the page. */
import { useSyncExternalStore } from 'react';

function ticker() {
  let v = 0, since = 0;
  const subs = new Set<() => void>();
  return {
    get: () => v,
    /** To the moment, for what has to meet a word: the place above is only told a few times a second. */
    now: (running: boolean) => (running ? v + Math.min(0.5, (Date.now() - since) / 1000) : v),
    set: (x: number) => { if (x !== v) { v = x; since = Date.now(); subs.forEach((f) => f()); } },
    on: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
  };
}
/** Seconds into the song playing on this device, and into the one on screen, which may be another device's (see connect.tsx). */
export const played = ticker(), shown = ticker();
export const usePosition = () => useSyncExternalStore(shown.on, shown.get, shown.get);
/** The player says where it is only twice a second. In between, the position goes on by itself, so the bar moves as soon as the song does. */
let said = { pos: 0, at: 0 }, clock: ReturnType<typeof setInterval> | undefined;
const go = () => {
  const now = said.pos + Math.min(0.8, (Date.now() - said.at) / 1000); // no further than that: the song may have stopped to load
  if (now > played.get() || played.get() - now > 0.5) played.set(now); // never a little back
};
export function follow(pos: number, running: boolean): void {
  clearInterval(clock);
  said = { pos, at: Date.now() };
  if (!running) return played.set(pos);
  go();
  clock = setInterval(go, 200);
}
/** Something worked out from the position; drawn again only when the outcome changes. `pick` must return a plain value. */
export const useAt = <T extends string | number | boolean>(pick: (seconds: number) => T): T => useSyncExternalStore(shown.on, () => pick(shown.get()), () => pick(shown.get()));
