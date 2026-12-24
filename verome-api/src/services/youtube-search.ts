/**
 * YouTube Search Service
 * Searches YouTube for videos, channels, and playlists through the JSON search its own website uses. (The results page, read
 * before, sometimes sends a server round in circles until the request fails.)
 */

export type Kind = "video" | "channel" | "playlist";
const ONLY: Record<Kind, string> = { video: "EgIQAQ%3D%3D", channel: "EgIQAg%3D%3D", playlist: "EgIQAw%3D%3D" };

export class YouTubeSearch {
  private suggestionsURL = "https://suggestqueries-clients6.youtube.com/complete/search";

  /** Throws when YouTube cannot be reached or sends something else, so that "no results" always means just that. */
  async search(kind: Kind, query: string | null, continuationToken?: string, region?: string) {
    if (!query && !continuationToken) throw new Error("Query is required for initial search");
    const what = continuationToken ? { continuation: continuationToken } : { query: query!.normalize("NFC"), params: ONLY[kind] };
    const context = { client: { clientName: "WEB", clientVersion: "2.20251013.01.00", hl: "en", ...(region ? { gl: region } : {}) } };
    const response = await fetch("https://www.youtube.com/youtubei/v1/search?prettyPrint=false", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...what, context }),
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error(`YouTube ${response.status}`);
    const data = await response.json();
    const rows = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents
      || data?.onResponseReceivedCommands?.flatMap((c: any) => c.appendContinuationItemsAction?.continuationItems || []);
    if (!rows) throw new Error("YouTube sent no results page");
    return this.read(rows, kind);
  }

  async getSuggestions(query: string): Promise<string[]> {
    try {
      const url = `${this.suggestionsURL}?ds=yt&client=youtube&q=${encodeURIComponent(query.normalize("NFC"))}`;
      const response = await fetch(url);
      const text = await response.text();
      const start = text.indexOf("(");
      const end = text.lastIndexOf(")");
      if (start === -1 || end === -1) return this.getStaticSuggestions(query);
      const json = JSON.parse(text.slice(start + 1, end));
      return (json[1] || []).map((item: any) => Array.isArray(item) ? item[0] : item).slice(0, 10);
    } catch {
      return this.getStaticSuggestions(query);
    }
  }

  // ─── Private ──────────────────────────────────────────────

  private read(rows: any[], kind: Kind) {
    const results: any[] = [];
    let continuationToken: string | null = null;
    for (const row of rows) {
      continuationToken = row.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token || continuationToken;
      for (const item of [row, ...(row.itemSectionRenderer?.contents || [])]) {
        if (kind === "video" && item.videoRenderer) results.push(this.parseVideoRenderer(item.videoRenderer));
        else if (kind === "channel" && item.channelRenderer) results.push(this.parseChannelRenderer(item.channelRenderer));
        else if (kind === "playlist" && item.playlistRenderer) results.push(this.parsePlaylistRenderer(item.playlistRenderer));
      }
    }
    return { results, continuationToken };
  }

  private parseVideoRenderer(v: any) {
    const badges = (v.ownerBadges || []).map((b: any) => b.metadataBadgeRenderer?.style);
    return {
      type: "video",
      id: v.videoId,
      title: v.title?.runs?.[0]?.text,
      duration: v.lengthText?.simpleText,
      channel: { id: v.ownerText?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId, name: v.ownerText?.runs?.[0]?.text },
      thumbnails: v.thumbnail?.thumbnails,
      publishedTime: v.publishedTimeText?.simpleText,
      viewCount: { text: v.viewCountText?.simpleText },
      /** YouTube vouches for the channel: a known one, or the artist's own */
      verified: badges.some((b: string) => b?.startsWith("BADGE_STYLE_TYPE_VERIFIED")),
      artistChannel: badges.includes("BADGE_STYLE_TYPE_VERIFIED_ARTIST"),
      about: (v.detailedMetadataSnippets || []).flatMap((s: any) => s.snippetText?.runs || []).map((r: any) => r.text).join("") || undefined,
      link: `https://www.youtube.com/watch?v=${v.videoId}`,
    };
  }

  private parseChannelRenderer(c: any) {
    return {
      type: "channel",
      channelId: c.channelId,
      title: c.title?.simpleText,
      thumbnail: c.thumbnail?.thumbnails?.[0]?.url,
      subscriberCount: c.subscriberCountText?.simpleText,
      videoCount: c.videoCountText?.simpleText,
      url: `https://www.youtube.com/channel/${c.channelId}`,
    };
  }

  private parsePlaylistRenderer(p: any) {
    return {
      type: "playlist",
      playlistId: p.playlistId,
      title: p.title?.simpleText,
      thumbnail: p.thumbnails?.[0]?.thumbnails?.[0]?.url,
      videoCount: p.videoCount,
      author: p.shortBylineText?.runs?.[0]?.text,
      url: `https://www.youtube.com/playlist?list=${p.playlistId}`,
    };
  }

  private getStaticSuggestions(query: string): string[] {
    return [query, `${query} video`, `${query} 2024`, `${query} tutorial`, `${query} song`];
  }
}
