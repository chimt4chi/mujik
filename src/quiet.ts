/** A cheap TV cannot draw, think and follow the remote at the same time. What can wait is done while the remote rests. */
import { isTV } from './tv';

const QUIET = 450, STEP = 120;
const opened = Date.now();
let moved = 0;
/** The remote was just used. */
export const remoteUsed = () => { moved = Date.now(); };
/** Runs `work` once the remote has rested for a moment, and not within the first `open` ms of the app. Returns the way to cancel it. */
export function whenQuiet(work: () => void, open = 0): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    const left = Math.max(QUIET - (Date.now() - moved), open - (Date.now() - opened));
    if (left > 0) timer = setTimeout(wait, left); else work();
  };
  timer = setTimeout(wait, STEP);
  return () => clearTimeout(timer);
}
/** The same to wait for. Only TVs wait. */
export const quiet = (open = 0): Promise<void> => (isTV ? new Promise((done) => { whenQuiet(done, open); }) : Promise.resolve());
