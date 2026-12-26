/**
 * YouTube Music response parsers
 * Extracts structured data from YouTube Music's internal API responses
 */

/** "Shankar Mahadevan | Alyssa Mendonca" is two people (some labels file them as one). */
export const people = (artists: { name: string; id?: string }[]): { name: string; id?: string }[] =>
  artists.flatMap((a) => (/\s[|｜]\s/.test(a.name) ? a.name.split(/\s+[|｜]\s+/).filter(Boolean).map((name) => ({ name })) : [a]));

export function parseSearchResults(data: any) {
  const results: any[] = [];
  let continuationToken: string | null = null;

  // Handle continuation responses
  const actions = data?.onResponseReceivedCommands || [];
  for (const action of actions) {
    const items = action?.appendContinuationItemsAction?.continuationItems || [];
    for (const entry of items) {
      if (entry.musicShelfRenderer || entry.musicShelfContinuation) {
        const shelf = entry.musicShelfRenderer || entry.musicShelfContinuation;
        for (const item of (shelf.contents || [])) {
          const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
          if (parsed) results.push(parsed);
        }
        continuationToken = shelf.continuations?.[0]?.nextContinuationData?.continuation || continuationToken;
      }
      if (entry.continuationItemRenderer) {
        continuationToken = entry.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token || continuationToken;
      }
    }
  }

  // Handle initial results
  if (results.length === 0) {
    const sections = data?.contents?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const section of sections) {
      if (section.musicCardShelfRenderer) {
        const topResult = parseTopResultCard(section.musicCardShelfRenderer);
        if (topResult) results.push(topResult);
      }
      if (section.musicShelfRenderer) {
        for (const item of (section.musicShelfRenderer.contents || [])) {
          const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
          if (parsed) results.push(parsed);
        }
        continuationToken = section.musicShelfRenderer.continuations?.[0]?.nextContinuationData?.continuation || continuationToken;
      }
    }
  }

  return { results, continuationToken };
}

export function parseTopResultCard(card: any) {
  if (!card) return null;

  const title = card.title?.runs?.[0]?.text;
  const subtitleRuns = card.subtitle?.runs || [];
  const thumbnail = card.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.[0]?.url;
  const videoId = card.onTap?.watchEndpoint?.videoId || card.buttons?.[0]?.buttonRenderer?.command?.watchEndpoint?.videoId;
  const browseId = card.onTap?.browseEndpoint?.browseId;

  const subtitleText = subtitleRuns.map((r: any) => r.text).join("");
  let resultType = "song";
  const lower = subtitleText.toLowerCase();
  if (lower.includes("video") || lower.includes("vidéo")) resultType = "video";
  else if (lower.includes("artist") || lower.includes("artiste")) resultType = "artist";
  else if (lower.includes("album")) resultType = "album";
  else if (lower.includes("playlist")) resultType = "playlist";

  const artistRun = subtitleRuns.find((r: any) =>
    r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType === "MUSIC_PAGE_TYPE_ARTIST"
  );
  const artists = artistRun ? [{ name: artistRun.text, id: artistRun.navigationEndpoint?.browseEndpoint?.browseId }] : [];

  return { title, thumbnails: [{ url: thumbnail }], videoId, browseId, artists, resultType, isTopResult: true, subtitle: subtitleText };
}

/** The words and the songs that go with them, out of whatever lists they are in: YouTube has more than one way of packing them. */
const suggested = (data: any): any[] => (data?.contents || []).flatMap((c: any) => {
  const list: any = Object.values(c).find((v: any) => Array.isArray(v?.contents));
  return list ? suggested(list) : [c];
});

/** The songs, artists and albums that come with the suggestions, as search results. */
export function parseSuggested(data: any, filter?: string) {
  const found = suggested(data).map((c) => c.musicResponsiveListItemRenderer).filter(Boolean).map((item) => {
    const kind = item.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text;
    const row = parseMusicItem(item)!;
    return { row, is: row.videoId ? `${kind}s`.toLowerCase() : row.browseId?.startsWith("UC") ? "artists" : row.browseId?.startsWith("MPRE") ? "albums" : "" };
  });
  if (filter) return found.filter((x) => x.is === filter).map((x) => x.row);
  return found.slice(0, 1).map((x) => ({ ...x.row, isTopResult: true }));
}

export function parseSuggestions(data: any): string[] {
  const suggestions: string[] = [];
  for (const content of suggested(data)) {
    const runs = content?.searchSuggestionRenderer?.suggestion?.runs || [];
    const text = runs.map((r: any) => r.text).join("");
    if (text) suggestions.push(text);
  }
  return suggestions;
}

export function parseMusicItem(item: any) {
  if (!item) return null;

  const title = item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.text;
  const thumbnail = item.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.[0]?.url;
  const videoId = item.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
    ?.playNavigationEndpoint?.watchEndpoint?.videoId;
  const browseId = item.navigationEndpoint?.browseEndpoint?.browseId;

  const subtitle = item.flexColumns?.[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const artists = people(subtitle
    .filter((r: any) => r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType === "MUSIC_PAGE_TYPE_ARTIST")
    .map((r: any) => ({ name: r.text as string, id: r.navigationEndpoint?.browseEndpoint?.browseId as string | undefined })));

  const others = (item.flexColumns || []).slice(1).map((c: any) => c.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []);
  const albumRun = others.flat().find((r: any) => r.navigationEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
    ?.browseEndpointContextMusicConfig?.pageType === "MUSIC_PAGE_TYPE_ALBUM");
  const album = albumRun ? { name: albumRun.text, id: albumRun.navigationEndpoint?.browseEndpoint?.browseId } : undefined;
  const duration = item.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs?.[0]?.text
    || subtitle.map((r: any) => r.text as string).reverse().find((x: string) => /^\d+:\d{2}(:\d{2})?$/.test(x));

  // "831M plays", in a column of its own or at the end of the line
  const plays = others.map((runs: any[]) => runs.map((r) => r.text).join("").match(/(?:^|• )([\d.,]+[KMB]?) plays$/)?.[1]).find(Boolean);

  return {
    title,
    thumbnails: [{ url: thumbnail }],
    videoId,
    browseId,
    artists,
    album,
    duration,
    plays,
    resultType: videoId ? "song" : browseId?.startsWith("UC") ? "artist" : "album",
  };
}

export function parseTwoRowItem(item: any) {
  if (!item) return null;
  return {
    title: item.title?.runs?.[0]?.text,
    subtitle: item.subtitle?.runs?.map((r: any) => r.text).join(""),
    thumbnails: item.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails,
    videoId: item.navigationEndpoint?.watchEndpoint?.videoId,
    browseId: item.navigationEndpoint?.browseEndpoint?.browseId,
    playlistId: item.navigationEndpoint?.watchEndpoint?.playlistId,
  };
}
