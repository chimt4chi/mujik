/**
 * Info Routes
 * /api/lyrics, /api/artist/info, /api/track/info
 */

import { json, error, keepFor } from "../helpers/response.ts";
import { findLyrics, sameSong } from "../services/lyrics.ts";
import type { YTMusic } from "../services/ytmusic.ts";
import { getArtistInfo, getTrackInfo } from "../services/lastfm.ts";
import { readTimed } from "../../../src/wordtimes.ts";

export async function handleInfoRoutes(pathname: string, searchParams: URLSearchParams, ytmusic: YTMusic): Promise<Response | null> {
  if (pathname === "/api/lyrics") {
    const title = searchParams.get("title"), artist = searchParams.get("artist") || "";
    if (!title) return error("Missing title");
    const duration = Number(searchParams.get("duration")) || 0, artists = [artist, ...(searchParams.get("others") || "").split("|").filter(Boolean)];
    const id = /^[\w-]{11}$/.test(searchParams.get("id") || "") ? searchParams.get("id")! : "";
    try {
      const found = await findLyrics(title, artists, duration, (song, seconds) => ytmusic.usualName(song, seconds), async () => {
        const own = await ytmusic.timedLyrics(id, { title, artists }, duration, (t, by) => sameSong(title, artists, t, by));
        return own && { trackName: title, artistName: artist, duration: own.seconds || undefined, syncedLyrics: own.lrc, source: own.source || "YouTube Music" };
      });
      if (!found.length) return json({ success: false, error: "Lyrics not found", results: [] }, 200, keepFor(3600));
      const off = (r: typeof found[number]) => duration ? Math.abs((r.duration || 0) - duration) : 0;
      // the same version comes back for more than one artist; synced ones first, then the closest in length
      const results = [...new Map(found.map((r) => ({ ...r, timed: r.syncedLyrics ? readTimed(r.lyricsfile) : undefined })).sort((a, b) => Number(!!a.timed) - Number(!!b.timed)).map((r) => [r.syncedLyrics || r.plainLyrics, r])).values()]
        .sort((a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics) || off(a) - off(b))
        .map(({ trackName, artistName, albumName, duration, plainLyrics, syncedLyrics, timed, source }) => ({ trackName, artistName, albumName, duration, plainLyrics: syncedLyrics ? undefined : plainLyrics, syncedLyrics, timed, source }));
      // the first one again by itself: that is all that versions of the app before 1.1.65 read
      return json({ success: true, ...results[0], results }, 200, keepFor(results[0].syncedLyrics ? 7 * 86400 : 3600));
    } catch (err) {
      return json({ success: false, error: `Lyrics are out of reach: ${err}` }, 503);
    }
  }

  if (pathname === "/api/artist/info") {
    const artist = searchParams.get("artist");
    if (!artist) return error("Missing artist");
    return json(await getArtistInfo(artist));
  }

  if (pathname === "/api/track/info") {
    const title = searchParams.get("title"), artist = searchParams.get("artist");
    if (!title || !artist) return error("Missing title and artist");
    return json(await getTrackInfo(title, artist));
  }

  return null;
}
