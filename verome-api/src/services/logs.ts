/**
 * Listening logs, which every device of a listener adds to: the history (a list) and what the suggestions learn from
 * ({ skips: a list, genres }). A device sends its whole log; what other devices had added meanwhile must not get lost.
 */
type Entry = { id: string; at: number; played?: number };
const MAX = { history: 1000, skips: 400 };

/** Both lists, newest first, every entry once (the one that was played further). Those without a time are mistakes of older apps. */
function together(mine: Entry[], theirs: Entry[], max: number): { list: Entry[]; news: boolean } {
  const all = new Map(mine.filter((e) => e.at > 0).map((e) => [`${e.id}|${e.at}`, e]));
  let news = false;
  for (const e of theirs) {
    const key = `${e.id}|${e.at}`, own = all.get(key);
    if (!(e.at > 0) || (own && (own.played ?? 0) >= (e.played ?? 0))) continue;
    all.set(key, e);
    news = true;
  }
  const list = [...all.values()].sort((a, b) => b.at - a.at).slice(0, max);
  return { list, news: news && list.some((e) => !mine.includes(e)) };
}

/** `news`: there is something in it that `mine` did not have. */
export function merge(mine: any, theirs: any): { value: unknown; news: boolean } {
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const { list, news } = together(mine, theirs, MAX.history);
    return { value: list, news };
  }
  if (Array.isArray(mine?.skips) && Array.isArray(theirs?.skips)) {
    const { list, news } = together(mine.skips, theirs.skips, MAX.skips);
    const genres = { ...theirs.genres, ...mine.genres };
    return { value: { ...mine, skips: list, genres }, news: news || Object.keys(genres).length > Object.keys(mine.genres ?? {}).length };
  }
  return { value: mine, news: false };
}
