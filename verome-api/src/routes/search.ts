/**
 * Search Routes
 * /api/search, /api/search/suggestions, /api/yt_search
 */

import { json, error, keepFor, shared } from "../helpers/response.ts";
import { detectRegionFromIP } from "../helpers/region.ts";
import type { YTMusic } from "../services/ytmusic.ts";
import type { Kind, YouTubeSearch } from "../services/youtube-search.ts";

export async function handleSearch(req: Request, searchParams: URLSearchParams, ytmusic: YTMusic, youtubeSearch: YouTubeSearch): Promise<Response> {
  const query = searchParams.get("q");
  const filter = searchParams.get("filter") || undefined;
  const continuationToken = searchParams.get("continuationToken") || undefined;
  const ignoreSpelling = searchParams.get("ignore_spelling") === "true";
  const withFallback = searchParams.get("fallback") !== "0";

  let region = searchParams.get("region") || searchParams.get("gl") || undefined;
  // English unless asked otherwise: in the listener's own language, titles and names come in other letters ("वफ़ा ने बेवफाई"),
  // and lyrics, videos and covers are filed under the Latin ones.
  const language = searchParams.get("language") || searchParams.get("hl") || "en";

  if (!region) region = (await detectRegionFromIP(req))?.country;

  if (!query && !continuationToken) return error("Missing 'q' or 'continuationToken'");

  const results = await ytmusic.search(query || "", filter, continuationToken, ignoreSpelling, region, language);

  // Add fallback YouTube IDs for songs
  if (withFallback && filter === "songs" && results.results?.length > 0) {
    const enhanced = await Promise.all(
      results.results.slice(0, 10).map(async (song: any) => {
        try {
          const ytResults = await youtubeSearch.search("video", `${song.title} ${song.artists?.[0]?.name || ""} official`);
          const alt = ytResults.results?.find((v: any) => v.channel?.name && !v.channel.name.includes("Topic") && v.id);
          if (alt) return { ...song, fallbackVideoId: alt.id, fallbackTitle: alt.title };
        } catch { /* skip */ }
        return song;
      })
    );
    results.results = [...enhanced, ...results.results.slice(10)];
  }

  return shared({ query, filter, region, language, ...results }, 86400, { Vary: "X-Vercel-IP-Country" });
}

export async function handleSearchSuggestions(searchParams: URLSearchParams, ytmusic: YTMusic, youtubeSearch: YouTubeSearch): Promise<Response> {
  const query = searchParams.get("q");
  if (!query) return error("Missing 'q'");
  const music = searchParams.get("music");
  const suggestions = music === "1" ? await ytmusic.getSearchSuggestions(query) : await youtubeSearch.getSuggestions(query);
  return json({ suggestions, source: music === "1" ? "youtube_music" : "youtube" }, 200, suggestions.length ? keepFor(86400) : {});
}

const KINDS: Record<string, Kind[]> = { videos: ["video"], channels: ["channel"], playlists: ["playlist"], all: ["video", "channel", "playlist"] };

export async function handleYTSearch(req: Request, searchParams: URLSearchParams, youtubeSearch: YouTubeSearch): Promise<Response> {
  const query = searchParams.get("q");
  const filter = searchParams.get("filter") || "all";
  const continuationToken = searchParams.get("continuationToken") || undefined;
  if (!query && !continuationToken) return error("Missing 'q' or 'continuationToken'");

  const region = (await detectRegionFromIP(req))?.country;
  const pages = await Promise.all((KINDS[filter] || []).map((kind) => youtubeSearch.search(kind, query, continuationToken, region)));
  const results = pages.flatMap((p) => p.results);
  const nextToken = pages.find((p) => p.continuationToken)?.continuationToken || null;
  return json({ filter, query, results, continuationToken: nextToken }, 200, results.length ? { ...keepFor(86400), Vary: "X-Vercel-IP-Country" } : {});
}
