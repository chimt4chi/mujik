/**
 * Timers that also run while the phone is locked. React Native freezes setTimeout as soon as its screen is hidden, which leaves
 * anything waiting on one (a retry, a request's time limit) stuck until the app is opened again. The silent player reports its
 * state about twice a second for as long as music plays, so those reports are used to run whatever is due.
 */
const waiting = new Map<number, { at: number; fn: () => void; timer: ReturnType<typeof setTimeout> }>();
let last = 0;

/** Like setTimeout. Returns a function that cancels it. */
export function after(ms: number, fn: () => void): () => void {
  const id = ++last;
  const cancel = () => { const w = waiting.get(id); if (w) { clearTimeout(w.timer); waiting.delete(id); } };
  waiting.set(id, { at: Date.now() + ms, fn, timer: setTimeout(() => { cancel(); fn(); }, ms) });
  return cancel;
}

/** Runs what is due; called with every report of the silent player. */
export function runDue() {
  const now = Date.now();
  for (const [id, w] of [...waiting]) if (w.at <= now && waiting.has(id)) { clearTimeout(w.timer); waiting.delete(id); w.fn(); }
}
