/**
 * Lyrics Service
 * Synced lyrics from LRCLib (free, no API key), and from YouTube Music for recordings nobody has timed there. LRCLib limits how often each internet connection may ask, and says how long to wait
 * when that is too often, so we wait and ask again. "Busy" is an error here, never "this song has no lyrics".
 */

import { sameTiming } from "../../../src/wordtimes.ts";

export type Row = { trackName?: string; artistName?: string; albumName?: string; duration?: number; plainLyrics?: string | null; syncedLyrics?: string | null; /** the same with word times, see src/wordtimes.ts */ lyricsfile?: string | null; hasWordSync?: boolean; /** who gave them, when it is not LRCLib */ source?: string };
export type Song = { title: string; artists: string[] };

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function ask(params: Record<string, string>, until: number): Promise<Row[]> {
  for (;;) {
    const response = await fetch(`https://lrclib.net/api/search?${new URLSearchParams(params)}`, {
      headers: { "User-Agent": "MusicApp v1.1" },
      signal: AbortSignal.timeout(Math.max(1000, until - Date.now())),
    });
    if (response.ok) {
      const rows = await response.json();
      return (Array.isArray(rows) ? rows : []).filter((r: Row) => r.syncedLyrics || r.plainLyrics?.trim());
    }
    // a little longer than asked, so that everyone who was turned away does not come back at the same moment
    const wait = (Number(response.headers.get("retry-after")) || 1) * 1000 * (1 + Math.random() * 0.3);
    if (response.status !== 429 || Date.now() + wait > until - 1500) throw new Error(`LRCLib ${response.status}`);
    await pause(wait);
  }
}

/** "Shankar Mahadevan | Alyssa Mendonca" is two people. Labels that stand for nobody are left out. */
export const namesIn = (credits: string[]): string[] =>
  [...new Set(credits.flatMap((x) => x.split(/\s*[|｜;,•·]\s*|\s+(?:&|\/|x|×|feat\.?|ft\.?|featuring)\s+/i)).map((x) => x.trim()))]
    .filter((x) => x && !/^(undefined|unknown( artist)?|various( artists?)?|chorus)$/i.test(x));

/** The title without "(Unplugged)", "- Remix", "| Film" and the like. */
const bare = (title: string) => title.replace(/\s*[([|｜].*$|\s+[-–]\s.*$/, "").trim() || title;
/** Letters only, however the name is spelt: "Uff Teri Adaa" = "Uff teri ada". */
const loose = (x: string) => x.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "")
  .replace(/ee/g, "i").replace(/oo/g, "u").replace(/w/g, "v").replace(/(.)\1+/g, "$1");
/** At most one letter differs: "Mendonca", "Mendonsa". */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0;
  while (i < a.length && a[i] === b[i]) i++;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  return Math.max(a.length, b.length) - i - j <= 1;
}
/** Names so common that sharing one says nothing. */
const COMMON = new Set(["singh", "kumar", "khan", "sharma", "music", "band", "the", "and"].map(loose));
const words = (names: string[]) => names.flatMap((n) => n.split(/[\s.\-_&,;/]+/)).map(loose).filter((w) => w.length > 3 && !COMMON.has(w));
function samePeople(a: string[], b: string[]): boolean {
  if (a.some((x) => b.some((y) => loose(x) === loose(y)))) return true;
  const other = words(b);
  return words(a).some((x) => other.some((y) => nearly(x, y)));
}
/** The same song by the same people, however they are spelt. */
export const sameSong = (title: string, artists: string[], other: string, others: string[]) => loose(bare(title)) === loose(bare(other)) && samePeople(namesIn(artists), namesIn(others));
/** Written in something else than Latin letters. */
const foreign = (x: string) => /[\u0370-\u1fff\u3040-\ud7ff]/.test(x);

/**
 * Versions that say when each word is sung are often filed under other people than the ones the song is known by (the composer of a film
 * song), so they are looked for by title, and then by the people named on the versions of this very recording.
 */
async function withWords(found: Row[], byTitle: Promise<Row[]>, title: string, asked: string[], duration: number): Promise<Row[]> {
  const fits = (r: Row) => Math.abs((r.duration || 0) - duration) <= 2, known = found.filter((r) => r.syncedLyrics && fits(r));
  if (!known.length || known.some((r) => r.hasWordSync)) return found;
  const same = (rows: Row[]) => rows.filter((r) => fits(r) && known.some((k) => sameTiming(k.syncedLyrics, r.syncedLyrics)));
  const more = same(await byTitle);
  if (!more.some((r) => r.hasWordSync)) {
    const had = new Set(asked.map(loose)), times = new Map<string, number>();
    for (const n of [...known, ...more].flatMap((r) => namesIn((r.artistName || "").split(/,\s*/)))) if (!had.has(loose(n))) times.set(n, (times.get(n) ?? 0) + 1);
    const others = [...times].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
    more.push(...(await Promise.all(others.map((n) => ask({ track_name: title, artist_name: n }, Date.now() + 4000).then(same).catch(() => [])))).flat());
  }
  return [...found, ...more.filter((r) => r.hasWordSync)];
}

/**
 * Every version of the song that has a text; they differ in length and timing. Film songs are filed under the composer, a singer
 * or both, so each credited artist is tried until one has a synced version that fits the length.
 * `lookUp` finds the song in YouTube Music's catalogue, for its usual name in Latin letters; `timed` its own lyrics for this very
 * recording, asked for only when none here fits.
 */
export async function findLyrics(title: string, credits: string[], duration = 0, lookUp?: (song: Song, duration: number) => Promise<Song | null>, timed?: () => Promise<Row | null>): Promise<Row[]> {
  let out: unknown;
  const found = await versions(title, credits, duration, lookUp).catch((err): Row[] => { out = err; return []; });
  if (found.some((r) => r.syncedLyrics && (!duration || Math.abs((r.duration || 0) - duration) <= 2))) return found;
  const own = await timed?.().catch(() => null);
  if (own) return [own, ...found];
  if (out) throw out;
  return found;
}

async function versions(title: string, credits: string[], duration: number, lookUp?: (song: Song, duration: number) => Promise<Song | null>): Promise<Row[]> {
  const until = Date.now() + 14_000;
  const fits = (r: Row, by: number) => !!duration && Math.abs((r.duration || 0) - duration) <= by;

  async function search(title: string, names: string[]): Promise<Row[]> {
    const found: Row[] = [];
    for (const name of names.slice(0, 3)) {
      try {
        found.push(...await ask({ track_name: title, artist_name: name }, until));
      } catch (err) {
        if (found.length) return found;
        throw err;
      }
      if (found.some((r) => r.syncedLyrics && (!duration || fits(r, 2)))) return found;
    }
    if (found.length) return found;
    // Names are spelt in many ways, titles less so: the title alone, as long as it is the same people, or the same length to the second
    // (and not a title that many songs have).
    const short = bare(title), key = loose(short);
    const alike = (r: Row) => loose(bare(r.trackName || "")) === key && (samePeople(names, namesIn([r.artistName || ""])) || (key.length >= 10 && fits(r, 2)));
    const same = (await ask({ track_name: short }, until)).filter(alike);
    if (same.length || !names.length) return same;
    // Many songs of that name: one word of the artist's narrows it down ("Sidhu Moosewala" is also "Sidhu Moose Wala").
    const word = names[0].split(/\s+/).find((w) => words([w]).length) || names[0];
    return (await ask({ q: `${short} ${word}` }, until)).filter((r) => loose(r.trackName || "").includes(key) && samePeople(names, namesIn([r.artistName || ""])));
  }

  const names = namesIn(credits);
  const usual = () => lookUp?.({ title, artists: names }, duration).then((s) => (s && (loose(s.title) !== loose(title) || !samePeople(s.artists, names)) ? s : null)).catch(() => null);
  if (foreign(title + names.join())) {
    const song = await usual();
    const found = song ? await search(song.title, namesIn(song.artists)) : [];
    return found.length ? found : search(title, names);
  }
  const byTitle = duration ? ask({ track_name: bare(title) }, Date.now() + 5000).catch(() => []) : Promise.resolve([]); // must not hold up the lyrics
  const found = await search(title, names);
  if (found.some((r) => r.syncedLyrics && fits(r, 2))) return withWords(found, byTitle, bare(title), names.slice(0, 1), duration);
  // only a text without times: somebody may have timed this recording under other names
  if (found.length) return [...found, ...(await byTitle).filter((r) => r.syncedLyrics && fits(r, 2) && sameSong(title, names, r.trackName || "", [r.artistName || ""]))];
  const song = await usual();
  return song ? search(song.title, namesIn(song.artists)) : [];
}
