/**
 * YouTube Music API - Core class
 * Handles search, browse, and player requests to YouTube Music's internal API
 */

import { Patience } from "../helpers/patience.ts";
import { people, parseSearchResults, parseSuggestions, parseSuggested, parseMusicItem, parseTwoRowItem } from "./ytmusic-parser.ts";

export class YTMusic {
  private baseURL = "https://music.youtube.com/youtubei/v1";
  private apiKey = "AIzaSyC9XL3ZjWjXClIX1FmUxJq--EohcD4_oSs";
  private searches = new Patience();
  private context = {
    client: {
      hl: "en",
      gl: "US",
      clientName: "WEB_REMIX",
      clientVersion: "1.20251015.03.00",
      platform: "DESKTOP",
      utcOffsetMinutes: 0,
    },
  };

  // ─── Search ───────────────────────────────────────────────

  async search(query: string, filter?: string, continuationToken?: string, _ignoreSpelling = false, region?: string, language?: string) {
    const normalizedQuery = query.normalize("NFC");
    const filterParams = this.getFilterParams(filter);

    const params: any = continuationToken
      ? { continuation: continuationToken }
      : filterParams
        ? { query: normalizedQuery, params: filterParams }
        : { query: normalizedQuery };

    const context = (region || language)
      ? { client: { ...this.context.client, gl: region || this.context.client.gl, hl: language || this.context.client.hl } }
      : this.context;

    try {
      return parseSearchResults(await this.searches.ask(`${this.baseURL}/search?key=${this.apiKey}`, { context, ...params }));
    } catch (err) {
      // The suggestions still come when searches do not, and with them the few best songs and artists.
      const results = continuationToken ? [] : await this.makeRequestWithContext("music/get_search_suggestions", { input: normalizedQuery }, context).then((d) => parseSuggested(d, filter), () => []);
      if (!results.length) throw err;
      return { results, continuationToken: null, few: true };
    }
  }

  /** What the catalogue calls this song, in Latin letters: the first result of the same length. */
  async usualName(song: { title: string; artists: string[] }, seconds: number): Promise<{ title: string; artists: string[] } | null> {
    const { results } = await this.search(`${song.title} ${song.artists[0] || ""}`.trim(), "songs", undefined, false, "IN", "en");
    const length = (x: any) => String(x.duration || "").split(":").reduce((sum, n) => sum * 60 + Number(n), 0);
    const hit = (results as any[]).slice(0, 5).find((x) => seconds > 0 && Math.abs(length(x) - seconds) <= 2);
    return hit ? { title: hit.title.replace(/\s*[([](?:from|feat|ft)\b[^)\]]*[)\]]/gi, "").trim(), artists: (hit.artists || []).map((a: any) => a.name) } : null;
  }

  /**
   * The words of this very recording and when each line is sung, as YouTube Music's own app shows them (it gets them from LyricFind,
   * Musixmatch and others, named in `source`). null when it does not know. A video's own cut of a song runs differently, so for that, and for uploads
   * by others, the same song is looked for in the catalogue by title and length.
   */
  async timedLyrics(videoId: string, song: { title: string; artists: string[] }, seconds: number, alike: (title: string, artists: string[]) => boolean): Promise<{ lrc: string; seconds: number; source: string } | null> {
    const length = (x: unknown) => String(x || "").split(":").reduce((sum, n) => sum * 60 + Number(n), 0);
    const open = async (id: string) => {
      const tabs: any[] = (await this.makeRequest("next", { videoId: id, isAudioOnly: true }).then((d) => {
        const next = d?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs || [];
        const rows: any[] = next[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];
        const v = rows.map((r) => r.playlistPanelVideoRenderer || r.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer).find((x) => x?.videoId === id);
        const kind = v?.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType, long = length(v?.lengthText?.runs?.[0]?.text);
        return kind === "MUSIC_VIDEO_TYPE_ATV" && (!seconds || Math.abs(long - seconds) <= 2) ? next : [];
      }));
      return tabs.map((t) => t.tabRenderer?.endpoint?.browseEndpoint?.browseId).find((x) => typeof x === "string" && x.startsWith("MPLYt")) as string | undefined;
    };
    let page = videoId ? await open(videoId) : undefined;
    if (!page && seconds) {
      const { results } = await this.search(`${song.title} ${song.artists[0] || ""}`.trim(), "songs", undefined, false, "IN", "en");
      const hit = (results as any[]).slice(0, 8).find((x) => x.videoId !== videoId && Math.abs(length(x.duration) - seconds) <= 2 && alike(x.title || "", (x.artists || []).map((a: any) => a.name)));
      if (hit) page = await open(hit.videoId);
    }
    if (!page) return null;
    // only the phone app's answer has the times
    const data = await this.makeRequestWithContext("browse", { browseId: page }, { client: { clientName: "ANDROID_MUSIC", clientVersion: "7.21.50", hl: "en", gl: "US" } });
    const found = data?.contents?.elementRenderer?.newElement?.type?.componentType?.model?.timedLyricsModel?.lyricsData;
    const rows = ((found?.timedLyricsData || []) as any[]).map((x) => ({ text: String(x?.lyricLine ?? "").trim(), at: Number(x?.cueRange?.startTimeMilliseconds ?? NaN) })).filter((x) => x.at >= 0);
    const sung = rows.filter((x) => /\p{L}/u.test(x.text));
    if (sung.length < 4 || new Set(sung.map((x) => x.at)).size < sung.length * 0.8) return null;
    // LyricFind's lines come up about half a second before they are sung (measured against LRCLib's), and here the words light up as they are sung
    const from = String(found?.sourceMessage || "").replace(/^source:\s*/i, ""), early = /lyricfind/i.test(from) ? 500 : 0;
    const stamp = (ms: number) => `[${String(Math.floor(ms / 60000)).padStart(2, "0")}:${((ms % 60000) / 1000).toFixed(2).padStart(5, "0")}]`;
    return { lrc: rows.map((x) => `${stamp(x.at && x.at + early)} ${/\p{L}/u.test(x.text) ? x.text : ""}`.trim()).join("\n"), seconds, source: from };
  }

  async getSearchSuggestions(query: string): Promise<string[]> {
    const data = await this.makeRequest("music/get_search_suggestions", { input: query.normalize("NFC") });
    return parseSuggestions(data);
  }

  // ─── Player ───────────────────────────────────────────────

  async getSong(videoId: string) {
    const data = await this.makeRequest("player", { videoId });
    const details = data?.videoDetails || {};
    return {
      videoId: details.videoId,
      title: details.title,
      author: details.author,
      lengthSeconds: details.lengthSeconds,
      thumbnail: details.thumbnail?.thumbnails?.[0]?.url,
    };
  }

  // ─── Browse: Album ────────────────────────────────────────

  async getAlbum(browseId: string) {
    const data = await this.makeRequest("browse", { browseId });

    const singleColumn = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;
    const twoColumnPrimary = data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents;
    const twoColumnSecondary = data?.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents;

    let title = "", artist = "", artistId: string | null = null, thumbnail = "", year = "";
    const idOf = (runs: any[]) => runs.find((r: any) => r.navigationEndpoint)?.navigationEndpoint.browseEndpoint?.browseId || null;

    const oldHeader = data?.header?.musicDetailHeaderRenderer ||
      data?.header?.musicImmersiveHeaderRenderer ||
      data?.header?.musicVisualHeaderRenderer;

    if (oldHeader) {
      title = oldHeader.title?.runs?.[0]?.text;
      const subtitleRuns = oldHeader.subtitle?.runs || oldHeader.straplineTextOne?.runs || [];
      artist = subtitleRuns.find((r: any) => r.navigationEndpoint)?.text || subtitleRuns[0]?.text;
      artistId = idOf(subtitleRuns);
      thumbnail = oldHeader.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url ||
        oldHeader.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url;
    }

    const primaryContents = twoColumnPrimary || singleColumn || [];
    for (const section of primaryContents) {
      if (section.musicResponsiveHeaderRenderer) {
        const h = section.musicResponsiveHeaderRenderer;
        title = h.title?.runs?.[0]?.text || title;
        const subtitleRuns = h.straplineTextOne?.runs || h.subtitle?.runs || [];
        artist = subtitleRuns.find((r: any) => r.navigationEndpoint)?.text || subtitleRuns[0]?.text || artist;
        artistId = idOf(subtitleRuns) || artistId;
        thumbnail = h.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url || thumbnail;
        for (const run of (h.subtitle?.runs || [])) {
          const yearMatch = run.text?.match(/\d{4}/);
          if (yearMatch) year = yearMatch[0];
        }
      }
      if (section.musicDescriptionShelfRenderer) {
        const subHeader = section.musicDescriptionShelfRenderer.subheader?.runs?.[0]?.text || "";
        const yearMatch = subHeader.match(/\d{4}/);
        if (yearMatch && !year) year = yearMatch[0];
      }
    }

    const trackContents = twoColumnSecondary || singleColumn || [];
    const tracks: any[] = [];
    for (const section of trackContents) {
      for (const item of (section.musicShelfRenderer?.contents || [])) {
        const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
        if (parsed) tracks.push(parsed);
      }
    }

    return { browseId, title, artist, artistId, thumbnail, year, trackCount: tracks.length, tracks };
  }

  // ─── Browse: Artist ───────────────────────────────────────

  async getArtist(browseId: string) {
    const data = await this.makeRequest("browse", { browseId });
    const header = data?.header?.musicImmersiveHeaderRenderer || data?.header?.musicVisualHeaderRenderer || {};
    const contents = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];

    const topSongs: any[] = [], albums: any[] = [], singles: any[] = [], videos: any[] = [];

    for (const section of contents) {
      const shelf = section.musicShelfRenderer;
      const carousel = section.musicCarouselShelfRenderer;

      if (shelf) {
        const t = shelf.title?.runs?.[0]?.text?.toLowerCase() || "";
        if (t.includes("song")) {
          for (const item of (shelf.contents || [])) {
            const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
            if (parsed) topSongs.push(parsed);
          }
        }
      }

      if (carousel) {
        const t = carousel.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text?.toLowerCase() || "";
        const items = (carousel.contents || []).map((item: any) => parseTwoRowItem(item.musicTwoRowItemRenderer)).filter(Boolean);
        if (t.includes("album")) albums.push(...items);
        else if (t.includes("single")) singles.push(...items);
        else if (t.includes("video")) videos.push(...items);
      }
    }

    return {
      browseId,
      name: header.title?.runs?.[0]?.text,
      description: header.description?.runs?.[0]?.text,
      thumbnail: header.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url,
      subscribers: header.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText?.runs?.[0]?.text,
      topSongs, albums, singles, videos,
    };
  }

  async getArtistSummary(artistId: string, country = "US") {
    const url = "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false";
    const body = { browseId: artistId, context: { client: { ...this.context.client, gl: country } } };

    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json();

    const header = data?.header?.musicImmersiveHeaderRenderer || data?.header?.musicVisualHeaderRenderer;
    const contents = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];

    let playlistId = null;
    for (const item of contents) {
      if (item.musicShelfRenderer?.title?.runs?.[0]?.text === "Top songs") {
        playlistId = item.musicShelfRenderer.contents?.[0]?.musicResponsiveListItemRenderer?.flexColumns?.[0]
          ?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.playlistId;
        break;
      }
    }

    let recommendedArtists = null;
    for (const item of contents) {
      const headerTitle = item.musicCarouselShelfRenderer?.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text;
      if (headerTitle === "Fans might also like") {
        recommendedArtists = (item.musicCarouselShelfRenderer.contents || []).map((it: any) => ({
          name: it.musicTwoRowItemRenderer?.title?.runs?.[0]?.text,
          browseId: it.musicTwoRowItemRenderer?.navigationEndpoint?.browseEndpoint?.browseId,
          thumbnail: it.musicTwoRowItemRenderer?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails?.[0]?.url,
        }));
        break;
      }
    }

    return {
      artistName: header?.title?.runs?.[0]?.text,
      artistAvatar: header?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.[0]?.url,
      playlistId,
      recommendedArtists,
    };
  }

  // ─── Browse: Playlist ─────────────────────────────────────

  async getPlaylist(playlistId: string) {
    const browseId = `VL${playlistId.replace(/^VL/, "")}`;
    const data = await this.makeRequest("browse", { browseId });

    const primaryContents = data?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    let title = "", author = "", description = "", thumbnail = "";

    for (const section of primaryContents) {
      if (section.musicResponsiveHeaderRenderer) {
        const h = section.musicResponsiveHeaderRenderer;
        title = h.title?.runs?.[0]?.text || "";
        const subtitleRuns = h.straplineTextOne?.runs || [];
        author = subtitleRuns.find((r: any) => r.navigationEndpoint)?.text || subtitleRuns[0]?.text || "";
        description = h.description?.musicDescriptionShelfRenderer?.description?.runs?.[0]?.text || "";
        thumbnail = h.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url || "";
      }
    }

    const oldHeader = data?.header?.musicDetailHeaderRenderer ||
      data?.header?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicDetailHeaderRenderer;
    if (oldHeader && !title) {
      title = oldHeader.title?.runs?.[0]?.text || "";
      const subtitleRuns = oldHeader.subtitle?.runs || [];
      author = subtitleRuns.find((r: any) => r.navigationEndpoint)?.text || subtitleRuns[0]?.text || "";
      thumbnail = oldHeader.thumbnail?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url ||
        oldHeader.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails?.slice(-1)[0]?.url || "";
    }

    const secondaryContents = data?.contents?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents || [];
    const tracks: any[] = [];

    for (const section of secondaryContents) {
      if (section.musicPlaylistShelfRenderer) {
        for (const item of (section.musicPlaylistShelfRenderer.contents || [])) {
          const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
          if (parsed) tracks.push(parsed);
        }
      }
      if (section.musicShelfRenderer) {
        for (const item of (section.musicShelfRenderer.contents || [])) {
          const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
          if (parsed) tracks.push(parsed);
        }
      }
    }

    if (tracks.length === 0) {
      const singleColumn = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
      for (const section of singleColumn) {
        if (section.musicShelfRenderer) {
          for (const item of (section.musicShelfRenderer.contents || [])) {
            const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
            if (parsed) tracks.push(parsed);
          }
        }
      }
    }

    return { playlistId: playlistId.replace(/^VL/, ""), title, author, description, thumbnail, trackCount: tracks.length, tracks };
  }

  // ─── Browse: Charts & Moods ───────────────────────────────

  async getCharts(country?: string) {
    const data = await this.makeRequest("browse", { browseId: "FEmusic_charts", formData: { selectedValues: [country || "US"] } });
    return this.parseChartsData(data);
  }

  async getMoodCategories() {
    const data = await this.makeRequest("browse", { browseId: "FEmusic_moods_and_genres" });
    return this.parseMoodsData(data);
  }

  async getMoodPlaylists(categoryId: string) {
    const data = await this.makeRequest("browse", { browseId: categoryId });
    const contents = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    const playlists: any[] = [];
    for (const section of contents) {
      for (const item of (section.musicShelfRenderer?.contents || [])) {
        const parsed = parseMusicItem(item.musicResponsiveListItemRenderer);
        if (parsed) playlists.push(parsed);
      }
    }
    return playlists;
  }

  // ─── Watch Playlist & Related ─────────────────────────────

  async getWatchPlaylist(videoId?: string, playlistId?: string, radio = false, shuffle = false, limit = 25) {
    const data = await this.makeRequest("next", { videoId, playlistId, radio, shuffle });
    const contents = data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer
      ?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];

    const tracks = contents.map((item: any) => {
      const video = item.playlistPanelVideoRenderer;
      if (!video) return null;
      return { videoId: video.videoId, title: video.title?.runs?.[0]?.text, author: video.shortBylineText?.runs?.[0]?.text, thumbnail: video.thumbnail?.thumbnails?.[0]?.url };
    }).filter(Boolean);

    return { tracks: tracks.slice(0, limit) };
  }

  /** The endless mix YouTube Music plays after a song: real songs that suit it, with credits, album and length. */
  async getSongRadio(videoId: string) {
    return this.queueRows(await this.makeRequest("next", { videoId, playlistId: `RDAMVM${videoId}`, params: "wAEB", isAudioOnly: true })).filter((x) => x.videoId !== videoId);
  }

  /** One recording, as the player shows it: with credits, album, cover and length. */
  async getOne(videoId: string) {
    return this.queueRows(await this.makeRequest("next", { videoId, isAudioOnly: true })).find((x) => x.videoId === videoId && x.title) ?? null;
  }

  private queueRows(data: any): any[] {
    const rows = data?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer
      ?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents || [];
    return rows.map((row: any) => {
      const v = row.playlistPanelVideoRenderer || row.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
      if (!v?.videoId) return null;
      const runs: any[] = v.longBylineText?.runs || [];
      const idOf = (r: any) => r.navigationEndpoint?.browseEndpoint?.browseId as string | undefined;
      const artists = runs.filter((r) => idOf(r)?.startsWith("UC")).map((r) => ({ name: r.text, id: idOf(r) }));
      const album = runs.find((r) => idOf(r)?.startsWith("MPRE"));
      return {
        videoId: v.videoId,
        title: v.title?.runs?.[0]?.text,
        artists: people(artists.length ? artists : [{ name: runs[0]?.text || "" }]),
        album: album ? { name: album.text, id: idOf(album) } : undefined,
        thumbnails: v.thumbnail?.thumbnails || [],
        duration: v.lengthText?.runs?.[0]?.text,
      };
    }).filter(Boolean);
  }

  async getRelated(videoId: string) {
    const url = `https://www.youtube.com/youtubei/v1/next?key=${this.apiKey}`;
    const body = { videoId, context: { client: { clientName: "WEB", clientVersion: "2.20251013.01.00" } } };

    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await response.json();

    const secondaryResults = data?.contents?.twoColumnWatchNextResults?.secondaryResults?.secondaryResults?.results || [];
    const results: any[] = [];

    for (const item of secondaryResults) {
      if (item.lockupViewModel) {
        const lockup = item.lockupViewModel;
        const metadata = lockup.metadata?.lockupMetadataViewModel;
        const contentImage = lockup.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel;
        const vid = lockup.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId || lockup.contentId;
        if (vid) {
          results.push({
            videoId: vid,
            title: metadata?.title?.content,
            artist: metadata?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content,
            thumbnail: contentImage?.image?.sources?.[0]?.url,
            duration: metadata?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[2]?.text?.content,
          });
        }
      } else if (item.compactVideoRenderer) {
        const video = item.compactVideoRenderer;
        const durationText = video.lengthText?.simpleText || "";
        let durationSeconds = 0;
        if (durationText) {
          const parts = durationText.split(":").map((p: string) => parseInt(p) || 0);
          if (parts.length === 2) durationSeconds = parts[0] * 60 + parts[1];
          else if (parts.length === 3) durationSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
        }
        if (video.videoId && !(durationSeconds > 0 && durationSeconds <= 60)) {
          results.push({
            videoId: video.videoId,
            title: video.title?.simpleText || video.title?.runs?.[0]?.text,
            artist: video.shortBylineText?.runs?.[0]?.text,
            thumbnail: video.thumbnail?.thumbnails?.[0]?.url,
            duration: durationText,
          });
        }
      }
    }

    return results.slice(0, 20);
  }

  // ─── Private: HTTP ────────────────────────────────────────

  private makeRequest(endpoint: string, params: any) { return this.makeRequestWithContext(endpoint, params, this.context); }

  private async makeRequestWithContext(endpoint: string, params: any, context: any) {
    const url = `${this.baseURL}/${endpoint}?key=${this.apiKey}`;
    // Now and then it does not answer, or with an error page: asking once more usually helps.
    for (let last = false; ; last = true) {
      try {
        const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ context, ...params }), signal: AbortSignal.timeout(4000) });
        if (response.ok) return await response.json();
        throw new Error(`YouTube Music ${response.status}`);
      } catch (err) {
        if (last) throw err;
      }
    }
  }

  // ─── Private: Filters ─────────────────────────────────────

  private getFilterParams(filter?: string): string | undefined {
    if (!filter) return undefined;
    const filterMap: Record<string, string> = {
      songs: "EgWKAQIIAWoKEAkQAxAEEAoQBQ%3D%3D",
      videos: "EgWKAQIQAWoKEAkQAxAEEAoQBQ%3D%3D",
      albums: "EgWKAQIYAWoKEAkQAxAEEAoQBQ%3D%3D",
      artists: "EgWKAQIgAWoKEAkQAxAEEAoQBQ%3D%3D",
      playlists: "EgWKAQIoAWoKEAkQAxAEEAoQBQ%3D%3D",
      community_playlists: "EgeKAQQoAEABagoQAxAEEAkQChAF",
      featured_playlists: "EgeKAQQoADgBagoQAxAEEAkQChAF",
    };
    return filterMap[filter] || undefined;
  }

  // ─── Private: Charts/Moods parsing ────────────────────────

  private parseChartsData(data: any) {
    const results: any[] = [];
    const contents = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const section of contents) {
      if (section.musicCarouselShelfRenderer) {
        const title = section.musicCarouselShelfRenderer?.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text;
        const items = (section.musicCarouselShelfRenderer?.contents || []).map((item: any) => parseTwoRowItem(item.musicTwoRowItemRenderer || item.musicResponsiveListItemRenderer)).filter(Boolean);
        if (title && items.length) results.push({ title, items });
      }
      if (section.musicShelfRenderer) {
        const title = section.musicShelfRenderer?.title?.runs?.[0]?.text;
        const items = (section.musicShelfRenderer?.contents || []).map((item: any) => parseMusicItem(item.musicResponsiveListItemRenderer)).filter(Boolean);
        if (title && items.length) results.push({ title, items });
      }
    }
    return results;
  }

  private parseMoodsData(data: any) {
    const results: any[] = [];
    const contents = data?.contents?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const section of contents) {
      if (section.gridRenderer) {
        const items = (section.gridRenderer?.items || []).map((item: any) => {
          const nav = item.musicNavigationButtonRenderer;
          if (!nav) return null;
          return { title: nav.buttonText?.runs?.[0]?.text, browseId: nav.clickCommand?.browseEndpoint?.browseId, color: nav.solid?.leftStripeColor };
        }).filter(Boolean);
        if (items.length) results.push({ title: "Moods & Genres", items });
      }
      if (section.musicCarouselShelfRenderer) {
        const title = section.musicCarouselShelfRenderer?.header?.musicCarouselShelfBasicHeaderRenderer?.title?.runs?.[0]?.text;
        const items = (section.musicCarouselShelfRenderer?.contents || []).map((item: any) => {
          const nav = item.musicNavigationButtonRenderer;
          if (!nav) return null;
          return { title: nav.buttonText?.runs?.[0]?.text, browseId: nav.clickCommand?.browseEndpoint?.browseId, color: nav.solid?.leftStripeColor };
        }).filter(Boolean);
        if (title && items.length) results.push({ title, items });
      }
    }
    return results;
  }
}
