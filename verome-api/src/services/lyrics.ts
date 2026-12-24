/**
 * Lyrics Service
 * Synced lyrics from LRCLib (free, no API key). It limits how often each internet connection may ask, and says how long to wait
 * when that is too often, so we wait and ask again. "Busy" is an error here, never "this song has no lyrics".
 */

type Row = { trackName?: string; artistName?: string; albumName?: string; duration?: number; plainLyrics?: string | null; syncedLyrics?: string | null };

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

/**
 * Every version of the song that has a text; they differ in length and timing. Film songs are filed under the composer, a singer
 * or both, so each credited artist is tried until one has a synced version that fits the length.
 */
export async function findLyrics(title: string, artists: string[], duration = 0): Promise<Row[]> {
  const until = Date.now() + 14_000;
  const found: Row[] = [];
  const good = () => found.some((r) => r.syncedLyrics && (!duration || Math.abs((r.duration || 0) - duration) <= 2));
  for (const artist of artists.slice(0, 3)) {
    try {
      found.push(...await ask({ track_name: title, artist_name: artist }, until));
    } catch (err) {
      if (found.length) return found;
      throw err;
    }
    if (good()) return found;
  }
  // the last try is less strict: any field may match, and "(Unplugged)" and the like are left out
  const bare = title.replace(/\s*[([].*$|\s+[-–]\s.*$/, "") || title;
  if (!found.length) found.push(...await ask({ q: `${bare} ${artists[0]}` }, until));
  return found;
}
