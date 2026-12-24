/** Changes to a queue, the same whether it is this device's (store.tsx) or that of a device being controlled (connect.tsx). `at` is the song playing. */
import type { Track } from './api';

/** A list as a new queue, from the song at `at`. `made`: the app put it together, so all but the song pressed are suggestions. */
export const start = (list: Track[], at: number, made = false): Track[] =>
  list.map((t, i) => { const auto = made && i !== at; return !!t.auto === auto ? t : { ...t, auto: auto || undefined }; });

/** After the songs already picked, before the automatic suggestions. */
export function add(q: Track[], at: number, t: Track): Track[] {
  const i = q.findIndex((x, k) => k > at && x.auto);
  return i < 0 ? [...q, t] : [...q.slice(0, i), t, ...q.slice(i)];
}
export function addNext(q: Track[], at: number, t: Track): Track[] {
  const i = Math.min(q.length, at + 1);
  return [...q.slice(0, i), t, ...q.slice(i)];
}
/** Only songs still to come can be removed or moved; for others the same queue comes back. */
export const remove = (q: Track[], at: number, i: number): Track[] => (i <= at || i >= q.length ? q : q.filter((_, k) => k !== i));
/** Puts the song at `from` in front of the one at `to` (the queue's length means the end). */
export function move(old: Track[], at: number, from: number, to: number): Track[] {
  if (from <= at || from >= old.length) return old;
  to = Math.max(at + 1, Math.min(old.length, to));
  if (to === from || to === from + 1) return old;
  // a song dropped among the suggestions becomes a suggestion; dropped among your own songs, it becomes yours
  const auto = to < old.length ? !!old[to].auto : !!old[old.length - 1].auto;
  const q = old.slice();
  const [it] = q.splice(from, 1);
  q.splice(to > from ? to - 1 : to, 0, { ...it, auto: auto || undefined });
  const head = q.slice(0, at + 1), tail = q.slice(at + 1);
  return [...head, ...tail.filter((x) => !x.auto), ...tail.filter((x) => x.auto)];
}
