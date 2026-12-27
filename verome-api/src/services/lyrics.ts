/**
 * Lyrics Service
 * Synced lyrics from LRCLib (free, no API key). It limits how often each internet connection may ask, and says how long to wait
 * when that is too often, so we wait and ask again. "Busy" is an error here, never "this song has no lyrics".
 */

export type Row = { trackName?: string; artistName?: string; albumName?: string; duration?: number; plainLyrics?: string | null; syncedLyrics?: string | null; /** the same with word times, see src/wordtimes.ts */ lyricsfile?: string | null };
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
/** Written in something else than Latin letters. */
const foreign = (x: string) => /[\u0370-\u1fff\u3040-\ud7ff]/.test(x);

/**
 * Every version of the song that has a text; they differ in length and timing. Film songs are filed under the composer, a singer
 * or both, so each credited artist is tried until one has a synced version that fits the length.
 * `lookUp` finds the song in YouTube Music's catalogue, for its usual name in Latin letters.
 */
export async function findLyrics(title: string, credits: string[], duration = 0, lookUp?: (song: Song, duration: number) => Promise<Song | null>): Promise<Row[]> {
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
  const found = await search(title, names);
  if (found.length) return found;
  const song = await usual();
  return song ? search(song.title, namesIn(song.artists)) : [];
}
