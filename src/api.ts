import { after } from './timers';
import { Image, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isTV } from './tv';
import { Script, canConvert, convertLine, lettersOf } from './translit';
import { TimedLine, readTimed, sameTiming, wordingApart } from './wordtimes';
export type YTVideo = {
  id: string; title: string; channel: string; secs: number; views?: number;
  /** YouTube vouches for the channel */ verified?: boolean; /** the start of the description */ about?: string;
};

import { getPlaylist } from './playlists';
import { fileNow, fileOf } from './saved';
import { note } from './log';
import { API_BASE } from './config';

export type Track = {
  id: string;
  title: string;
  artist: string;
  /** MusicBrainz artist id of the first credited artist, when known */
  artistId?: string;
  /** Each credited artist separately, when the source lists them (MusicBrainz); otherwise derived from `artist`. */
  artists?: Credit[];
  /** MusicBrainz release / release-group ids of the album, when known (used to open the album) */
  releaseId?: string;
  rgId?: string;
  album: string;
  art: string;
  ms: number;
  /** Direct full-length stream URL, when the track came from a streaming source */
  url?: string;
  /** YouTube video id to play, when the track came from Verome API */
  yt?: string;
  /** Added automatically by the queue's suggestions (not picked by the listener) */
  auto?: boolean;
};

/** Verome API (YouTube Music search, trending, video lookup). Defaults to a local `deno task start` server; set EXPO_PUBLIC_VEROME_API_URL for a deployed one (a phone or emulator needs your PC's LAN IP, not localhost). */
const VEROME = API_BASE;
const durSecs = (s?: string) => (s || '').split(':').reduce((a, p) => a * 60 + (Number(p) || 0), 0);

/** One more try when the server hiccups (a cold start, a dropped connection), but not after a full timeout. */
async function verome(path: string, params: Record<string, string | number> = {}, timeoutMs = 9000): Promise<any> {
  try { return await veromeOnce(path, params, timeoutMs); }
  catch (e: any) {
    if (e?.name === 'AbortError' || /error 4\d\d/.test(e?.message || '')) throw e;
    await sleep(400);
    return veromeOnce(path, params, timeoutMs);
  }
}
async function veromeOnce(path: string, params: Record<string, string | number>, timeoutMs: number): Promise<any> {
  const ctl = new AbortController();
  const done = after(timeoutMs, () => ctl.abort());
  try {
    // always English: left alone the server picks the language of the listener's country, and names stop matching
    // and a search written the same way every time finds the answer somebody else has got already
    const qs = new URLSearchParams(Object.entries({ language: 'en', ...params }).map(([k, v]) => [k, k === 'q' ? tidy(String(v)) : String(v)]));
    const r = await fetch(`${VEROME}${path}?${qs}`, { signal: ctl.signal });
    if (!r.ok) throw new Error(`Verome API error ${r.status}`);
    return await r.json();
  } finally { done(); }
}

/** YouTube Music returns 60px thumbnails (…=w60-h60-…); the same URL serves larger sizes when the size is rewritten. */
const hqArt = (u?: string) => (u || '').replace(/=w\d+-h\d+/, '=w544-h544').replace(/\/(default|mqdefault|hqdefault)\.jpg/, '/hqdefault.jpg');

const veromeTrack = (x: any): Track => (notePlays(x), {
  id: x.videoId, yt: x.videoId, title: x.title || x.name || '',
  artist: x.artist || (x.artists || []).map((a: any) => a.name).join(', '), album: (typeof x.album === 'string' ? x.album : x.album?.name) || '',
  art: hqArt(x.thumbnails?.[x.thumbnails.length - 1]?.url || x.thumbnail), ms: durSecs(x.duration) * 1000,
  ...(Array.isArray(x.artists) && x.artists.length ? {
    artists: x.artists.map((a: any, i: number): Credit => ({ name: a.name, id: a.id, join: i < x.artists.length - 1 ? ', ' : '' })),
    artistId: x.artists[0].id,
  } : {}),
  rgId: typeof x.album === 'object' ? x.album?.id : undefined,
});

const MB = 'https://musicbrainz.org/ws/2';
const LB = 'https://api.listenbrainz.org/1'; // only for artist popularity
/** Your project URL or email, sent in the MusicBrainz User-Agent on native builds so they can contact you. */
const CONTACT = 'https://example.com/mujik';
const sleep = (ms: number) => new Promise<void>((r) => { after(ms, r); });

const covers = new Map<string, Promise<string>>();
/** A cover found by song name, for tracks whose own artwork is missing (the Cover Art Archive has many gaps). */
export function findCover(title: string, artist: string): Promise<string> {
  const main = artist.split(/,| & | feat\.? | ft\.? | w\/ /i)[0];
  const term = `${main} ${title}`.trim();
  let hit = covers.get(term);
  if (!hit) {
    hit = fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term, entity: 'song', limit: '1' }))
      .then((r) => r.json())
      .then((d) => String(d.results?.[0]?.artworkUrl100 || '').replace('100x100', '400x400'))
      .catch(() => { covers.delete(term); return ''; });
    covers.set(term, hit);
  }
  return hit;
}

export const artUrl = (type: 'release' | 'release-group', id: string) =>
  `https://coverartarchive.org/${type}/${id}/front-250`;

/** An error whose message is written for the listener; any other error is shown as a generic message. */
export class UserError extends Error {}

/** join: the text shown after the name (" & ", ", ", " feat. "), so the credit reads exactly as written. */
export type Credit = { name: string; id?: string; join?: string };
const creditsOf = (ac?: any[]): Credit[] | undefined =>
  ac?.length ? ac.map((a) => ({ name: a.name || a.artist?.name || '', id: a.artist?.id, join: a.joinphrase || '' })).filter((c) => c.name) : undefined;

/** The individual artists behind a credit like "Jessie J, Ariana Grande & Nicki Minaj" (one link each). */
export function artistCredits(t: Track): Credit[] {
  if (t.artists?.length) return t.artists;
  // Capturing split: [name, separator, name, separator, name...]
  const parts = (t.artist || '').split(/(\s*,\s+|\s+&\s+|\s+(?:feat\.?|ft\.?|featuring|with|x|vs\.?)\s+)/i);
  const out: Credit[] = [];
  for (let i = 0; i < parts.length; i += 2) {
    const name = parts[i].trim();
    if (name) out.push({ name, id: out.length === 0 ? t.artistId : undefined, join: parts[i + 1] || '' });
    else if (out.length) out[out.length - 1].join += parts[i + 1] || '';
  }
  return out;
}

/** Page id for one credited artist: a YouTube Music channel (UC…), else a MusicBrainz id. If the whole credit is itself one artist ("Simon & Garfunkel", "Tyler, The Creator"), that wins. */
export async function resolveArtistId(full: string, c: Credit, o: MbOpts = {}): Promise<string | null> {
  if (c.id?.startsWith('UC')) return c.id;
  const split = !!full && norm(full) !== norm(c.name);
  const [whole, own] = await Promise.all([split ? findChannel(full).catch(() => '') : '', findChannel(c.name).catch(() => '')]);
  if (whole || own || c.id) return whole || own || c.id!;
  return (split ? await findArtistId(full, o).catch(() => null) : null) || findArtistId(c.name, o);
}

export const credit = (ac?: any[]): string =>
  (ac || []).map((a) => (a.name || a.artist?.name) + (a.joinphrase || '')).join('');

/* ---------- MusicBrainz (max 1 request/second) ---------- */
/** prio 0 = the user is waiting (search, opening a page); 1 = background (artist photos).
 *  gen: the search generation a request belongs to; queued requests of an older search are dropped. */
export type MbOpts = { prio?: 0 | 1; gen?: number };
type Job = { prio: 0 | 1; gen?: number };
type Waiter = { job: Job; go: () => void; drop: (e: Error) => void };

let searchGen = 0;                      // bumped by every new search
const nextSearch = () => ++searchGen;
const isStale = (job: Job) => job.gen !== undefined && job.gen !== searchGen;
export class StaleError extends Error {}

const waiters: Waiter[] = [];
let lastStart = 0, pumping = false;
/** Wait for a free 1-second slot. High-priority jobs go first; jobs of a superseded search are rejected without using a slot. */
function slot(job: Job): Promise<void> {
  return new Promise((go, drop) => { waiters.push({ job, go, drop }); void pump(); });
}
async function pump() {
  if (pumping) return;
  pumping = true;
  try {
    while (waiters.length) {
      const wait = lastStart + 1000 - Date.now();
      if (wait > 0) await sleep(wait);
      for (let i = waiters.length - 1; i >= 0; i--)
        if (isStale(waiters[i].job)) waiters.splice(i, 1)[0].drop(new StaleError('superseded'));
      if (!waiters.length) break;
      let i = waiters.findIndex((w) => w.job.prio === 0);
      if (i < 0) i = 0;
      const [w] = waiters.splice(i, 1);
      lastStart = Date.now();
      w.go();
    }
  } finally { pumping = false; }
}

const mbCache = new Map<string, { p: Promise<any>; job: Job }>();

export function mb(path: string, params: Record<string, string | number> = {}, o: MbOpts = {}): Promise<any> {
  const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), fmt: 'json' });
  const url = `${MB}/${path}?${qs}`;
  const hit = mbCache.get(url);
  if (hit) {
    // Same request already queued: adopt it for the newer search / higher priority so it isn't dropped.
    if (o.gen === undefined) delete hit.job.gen; else if (hit.job.gen !== undefined) hit.job.gen = Math.max(hit.job.gen, o.gen);
    if ((o.prio ?? 0) < hit.job.prio) hit.job.prio = 0;
    return hit.p;
  }
  const job: Job = { prio: o.prio ?? 0, gen: o.gen };
  const run = async () => {
    // Browsers forbid setting User-Agent; native clients should identify themselves.
    const headers: Record<string, string> = { Accept: 'application/json' };
    // MusicBrainz asks for "Application/version ( contact-url-or-email )". Set CONTACT before publishing the app.
    if (Platform.OS !== 'web') headers['User-Agent'] = `Mujik/0.1 ( ${CONTACT} )`;
    for (let i = 0; i < 3; i++) {
      await slot(job);
      // MusicBrainz sometimes stalls for several seconds; give up after 4s and retry in the next slot.
      const ctl = new AbortController();
      const done = after(4000, () => ctl.abort());
      let r: Response;
      try { r = await fetch(url, { headers, signal: ctl.signal }); }
      catch (e) { if (i === 2) throw e; continue; }
      finally { done(); }
      if (r.status === 503) continue;   // busy: the next slot is already ~1s away
      if (!r.ok) throw new Error(`MusicBrainz error ${r.status}`);
      return r.json();
    }
    throw new Error('MusicBrainz is busy, try again shortly');
  };
  const p = run();
  mbCache.set(url, { p, job });
  p.catch(() => { if (mbCache.get(url)?.p === p) mbCache.delete(url); });
  return p;
}

/** Remember recent search results so retyping or going back is instant (failed searches are not kept). */
const searchCache = new Map<string, Promise<any>>();
function cachedSearch<T>(key: string, gen: number, make: () => Promise<T>): Promise<T> {
  const hit = searchCache.get(key);
  if (hit) return hit;
  const p = make();
  searchCache.set(key, p);
  // A search cut short by a newer one may hold partial results: don't keep it.
  const forget = () => { if (searchCache.get(key) === p) searchCache.delete(key); };
  p.then(() => { if (gen !== searchGen) forget(); }, forget);
  if (searchCache.size > 60) searchCache.delete(searchCache.keys().next().value!);
  return p;
}
const tidy = (q: string) => q.trim().toLowerCase().replace(/\s+/g, ' ');
const searchKey = (kind: string, q: string) => kind + ':' + tidy(q);

export function trackFromRecording(r: any): Track {
  const rel = (r.releases || [])[0];
  return { id: r.id, title: r.title, artist: credit(r['artist-credit']), artistId: r['artist-credit']?.[0]?.artist?.id, artists: creditsOf(r['artist-credit']), releaseId: rel?.id, rgId: rel?.['release-group']?.id, album: rel?.title || '', art: rel ? artUrl('release', rel.id) : '', ms: r.length || 0 };
}

export function trackFromMedia(release: any, t: any): Track {
  return {
    id: t.recording?.id || t.id, title: t.title,
    artist: credit(t['artist-credit']) || credit(release['artist-credit']),
    artistId: (t['artist-credit'] || release['artist-credit'])?.[0]?.artist?.id,
    artists: creditsOf(t['artist-credit'] || release['artist-credit']),
    releaseId: release.id, rgId: release['release-group']?.id,
    album: release.title, art: artUrl('release', release.id), ms: t.length || 0,
  };
}

export type Group = { id: string; kind: 'artist' | 'album'; title: string; sub: string; art: string };

export function search(kind: 'audius' | 'recording' | 'artist' | 'release-group', q: string): Promise<Track[] | Group[]> {
  const gen = nextSearch();
  return cachedSearch(searchKey(kind, q), gen, async (): Promise<Track[] | Group[]> => {
    if (kind === 'audius') return audiusSearch(q);
    if (kind === 'recording') return searchSongs(q, { gen });
    const found = kind === 'artist' ? await ytArtists(q).catch(() => []) : await ytAlbums(q).catch(() => []);
    if (found.length) return found;
    const d = await mb(kind, { query: q, limit: 25 }, { gen });
    if (kind === 'artist') return (d.artists || []).map(artistGroup);
    const albums: Group[] = (d['release-groups'] || []).map(albumGroup);
    return sortAlbums(albums, []);
  });
}

/* ---- Fuzzy matching (typos + partial words), modelled on how Spotify resolves "radiohed karma polic" to Radiohead - Karma Police ---- */
function lev(a: string, b: string): number {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** Does query word `q` plausibly mean candidate word `w`? Exact, a typed prefix ("polic"), or a small typo ("radiohed"). */
export function softWord(q: string, w: string): boolean {
  if (q === w) return true;
  if (q.length >= 3 && w.startsWith(q)) return true;
  const tol = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (tol && Math.abs(q.length - w.length) <= tol && lev(q, w) <= tol) return true;
  // typo inside a partially typed word: compare with the same-length prefix
  if (q.length >= 5 && w.length > q.length && lev(q, w.slice(0, q.length)) <= 1) return true;
  return false;
}
/** Fraction of query words that soft-match a word of `title artist`. */
function coverage(q: string, title: string, artist: string): number {
  const qw = norm(q).split(' ').filter(Boolean);
  const cw = norm(`${title} ${artist}`).split(' ').filter(Boolean);
  if (!qw.length) return 0;
  return qw.filter((w) => cw.some((c) => softWord(w, c))).length / qw.length;
}
/** MusicBrainz Lucene query tolerant to typos (~) and a partly typed last word (*). */
function fuzzyRecordingQuery(q: string): string {
  const ws = norm(q).split(' ').filter(Boolean);
  return ws.map((w, i) => {
    const t = w;
    const fz = t.length >= 5 ? `${t}~2` : `${t}~1`;
    const v = i === ws.length - 1 ? `(${t}* OR ${fz})` : t.length >= 4 ? fz : t;
    return `(recording:${v} OR artist:${v})`;
  }).join(' AND ');
}

/** Songs: if the query contains a known artist's name ("radiohead creep"), search that artist's recordings for the rest. */
/** Verome API song search (YouTube Music): one call, results already carry a playable YouTube video id. */
async function labsSongs(q: string): Promise<Track[]> {
  {
    const d = await verome('/api/search', { q, filter: 'songs', fallback: 0 });
    const rows = ((d.results || []) as any[]).filter((x) => x.videoId).map((x) => {
      const t = veromeTrack({ ...x, artist: (x.artists || []).map((a: any) => a.name).join(', ') });
      return { recording_name: t.title, artist_credit_name: t.artist, t };
    });
    const seen = new Set<string>();
    // Re-rank so "song artist" and "artist song" (either order) put the real song by that artist first, covers/remixes last.
    const qn = norm(q), qw = new Set(qn.split(' ').filter(Boolean));
    const wantsNoise = NOISE.test(q);
    const scored = rows.map((x, i) => {
      const aw = norm(x.artist_credit_name).split(' ').filter(Boolean);
      const artistIn = aw.length > 0 && aw.every((w) => qw.has(w));
      const rest = qn.split(' ').filter((w) => !(artistIn && aw.includes(w))).join(' ');
      const tn = norm(x.recording_name);
      let sc = -i;
      if (artistIn) sc += 30; else if (aw.some((w) => qw.has(w))) sc += 8;
      if (tn === rest) sc += 40; else if (tn === qn) sc += 25; else if (rest && tn.startsWith(rest)) sc += 12;
      if (!wantsNoise && isNoise(x.recording_name)) sc -= 40;
      if (!artistIn && [...qw].every((w) => tn.split(' ').includes(w))) sc -= 25;  // uploads titled "Artist - Song" by someone else
      return { x, sc };
    }).sort((a, b) => b.sc - a.sc).map((o) => o.x);
    return scored
      .filter((x) => { const k = norm(x.recording_name) + '|' + norm(x.artist_credit_name); return !seen.has(k) && !!seen.add(k); })
      .map((x) => x.t);
  }
}

/** Apple's catalogue ranks by popularity+relevance much like Spotify ("bang bang" -> Jessie J, K'naan, Nancy Sinatra...). Used as the main candidate source. */
async function itunes(term: string, entity: string, limit: number): Promise<any[]> {
  const ctl = new AbortController();
  const done = after(5000, () => ctl.abort());
  try {
    const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term, media: 'music', entity, limit: String(limit) }), { signal: ctl.signal });
    return (await r.json()).results || [];
  } catch { return []; } finally { done(); }
}

const itunesTrack = (x: any): Track => ({
  id: 'it:' + x.trackId, title: x.trackName, artist: x.artistName, album: x.collectionName || '',
  art: (x.artworkUrl100 || '').replace('100x100', '300x300'), ms: x.trackTimeMillis || 0,
});

async function itunesSongs(q: string): Promise<Track[]> {
  const ctl = new AbortController();
  const done = after(5000, () => ctl.abort());
  try {
    const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: q, media: 'music', entity: 'song', limit: '40' }), { signal: ctl.signal });
    const rows: any[] = (await r.json()).results || [];
    const wantsNoise = NOISE.test(q) || /bonus|deluxe|remaster/i.test(q);
    const seen = new Set<string>();
    return rows
      .filter((x) => wantsNoise || !(isNoise(x.trackName) || ALBUM_NOISE.test(x.collectionName || '') || /bonus track|deluxe|remaster/i.test(x.trackName)))
      .filter((x) => { const k = norm(x.trackName) + '|' + norm(x.artistName); return !seen.has(k) && !!seen.add(k); })
      .map((x): Track => ({
        id: 'it:' + x.trackId, title: x.trackName, artist: x.artistName, album: x.collectionName || '',
        art: (x.artworkUrl100 || '').replace('100x100', '300x300'), ms: x.trackTimeMillis || 0,
      }));
  } catch { return []; } finally { done(); }
}

const ytRows = async (q: string, filter: string): Promise<any[]> => (await verome('/api/search', { q, filter, fallback: 0 })).results || [];

/** YouTube Music's own order (it understands typos, half-typed words, lyrics and popularity); only covers, remixes and
 *  uploads without a credited artist are moved down, unless the search asks for them. */
async function ytSongs(q: string): Promise<Track[]> {
  const wantsNoise = NOISE.test(q);
  const seen = new Set<string>();
  return (await ytRows(q, 'songs')).filter((x) => x.videoId && x.title).map(veromeTrack)
    .filter((t) => { const k = `${norm(t.title) || t.title}|${norm(t.artist)}`; return !seen.has(k) && !!seen.add(k); })
    .map((t, i) => ({ t, k: i + (!wantsNoise && isNoise(t.title) ? 100 : 0) + (t.artist ? 0 : 200) }))
    .sort((a, b) => a.k - b.k).map((x) => x.t);
}
/** While the last word is still being typed ("blindi"), YouTube Music looks for that very word. Returns the search its suggestions
 *  complete it to ("blinding lights"), or '' when the results already contain the word as typed so far. */
/** The first suggestion that goes on with the last word itself. None when the words as typed are suggested, alone or with more after them: they are whole. */
function ending(typed: string, suggestions: string[]): string {
  const all = suggestions.map(norm);
  return all.some((s) => s === typed || s.startsWith(typed + ' ')) ? '' : suggestions[all.findIndex((s) => s.startsWith(typed))] ?? '';
}
async function completed(q: string, results: string[], suggestions: Promise<string[]>): Promise<string> {
  const typed = norm(q), last = typed.split(' ').pop() || '';
  if (last.length < 2 || results.some((r) => norm(r).split(' ').some((w) => w.startsWith(last)))) return '';
  return ending(typed, await suggestions);
}
const suggestCache = new Map<string, Promise<string[]>>();
/** What a half-typed search is likely to become; empty when unknown. */
export function suggest(q: string): Promise<string[]> {
  const key = q.trim().toLowerCase();
  const hit = suggestCache.get(key);
  if (hit) return hit;
  const p = verome('/api/search/suggestions', { q: key, music: 1 }, 4000).then((d) => (d.suggestions || []).filter((x: any) => typeof x === 'string'))
    .catch(() => { suggestCache.delete(key); return []; });
  suggestCache.set(key, p);
  if (suggestCache.size > 100) suggestCache.delete(suggestCache.keys().next().value!);
  return p;
}
const headlines = (songs: Track[]) => songs.slice(0, 5).map((t) => `${t.title} ${t.artist}`);

const thumb = (x: any) => hqArt(x.thumbnails?.[x.thumbnails.length - 1]?.url);
async function ytArtists(q: string): Promise<Group[]> {
  return (await ytRows(q, 'artists')).filter((x) => x.browseId?.startsWith('UC') && x.title)
    .map((x): Group => ({ id: x.browseId, kind: 'artist', title: x.title, sub: 'Artist', art: thumb(x) }));
}
async function ytAlbums(q: string): Promise<Group[]> {
  const list = (await ytRows(q, 'albums')).filter((x) => x.browseId?.startsWith('MPRE') && x.title)
    .map((x): Group => ({ id: x.browseId, kind: 'album', title: x.title, sub: `${(x.artists || []).map((a: any) => a.name).join(', ')} • Album`.replace(/^ • /, ''), art: thumb(x) }));
  return sortAlbums(list, []);
}

export async function searchSongs(q: string, o: MbOpts = {}): Promise<Track[]> {
  const hints = suggest(q);
  let yt = await ytSongs(q).catch(() => [] as Track[]);
  const full = await completed(q, headlines(yt), hints);
  if (full) yt = await ytSongs(full).then((x) => (x.length ? x : yt)).catch(() => yt);
  return yt.length ? yt : searchSongsElsewhere(q, o); // the other catalogues stand in when YouTube Music has nothing
}
async function searchSongsElsewhere(q: string, o: MbOpts = {}): Promise<Track[]> {
  const [apple, rest] = await Promise.all([itunesSongs(q), searchSongsInner(q, o)]);
  const words = (x: string) => norm(x).split(' ').filter(Boolean);
  const qTokens = words(q);
  const cands = [...apple, ...rest];
  /** The query minus one artist's words ("blinding lights the weeknd" - "the weeknd" = "blinding lights"). */
  const leftoverFor = (artist: string) => {
    const left = [...qTokens];
    for (const w of words(artist)) { const i = left.indexOf(w); if (i < 0) return null; left.splice(i, 1); }
    return left.length ? left.join(' ') : null;
  };
  // "song + artist" queries: an artist counts as named only if the rest of the query is one of their song titles.
  // ("karma police" names no artist even though a band has that name; "bang bang" doesn't name the artist "Bang".)
  let named = '', leftover = '';
  for (const t of cands) {
    for (const a of t.artist.split(/,| & | feat\.? | x /i).map(norm).filter(Boolean)) {
      const left = leftoverFor(a);
      if (left && norm(t.title) === left && a.length > named.length) { named = a; leftover = left; }
    }
  }
  const byNamed = (t: Track) => !!named && norm(t.artist).includes(named);
  // An upload titled "Blinding Lights The Weeknd" by someone else is a re-upload, not the song.
  const junk = (t: Track) => !!named && !byNamed(t) && norm(t.title).includes(named);
  const wantsNoise = NOISE.test(q);
  const bad = (t: Track) => junk(t) || (!wantsNoise && isNoise(t.title));
  // The named artist's recording of exactly that title comes first.
  const exact = (t: Track) => byNamed(t) && norm(t.title) === leftover;
  // Apple's order (popular first) leads when it really matches every typed word; MusicBrainz/ListenBrainz fill in the rest.
  const lead = apple.filter((t) => !bad(t) && coverage(q, t.title, t.artist) >= 0.99).slice(0, 15);
  const seen = new Set(lead.map((t) => norm(t.title) + '|' + norm(t.artist)));
  const all = [...lead, ...rest.filter((t) => !seen.has(norm(t.title) + '|' + norm(t.artist)))];
  // Stable order otherwise; covers, remixes and re-uploads go last instead of disappearing.
  const rank = (t: Track) => (exact(t) ? 0 : 1) + (bad(t) ? 2 : 0);
  return all.map((t, i) => ({ t, k: rank(t) * 1000 + i })).sort((x, y) => x.k - y.k).map((x) => x.t).slice(0, 25);
}

async function searchSongsInner(q: string, o: MbOpts = {}): Promise<Track[]> {
  let labs: Track[] = [];
  try { labs = await labsSongs(q); } catch {}
  const good = (ts: Track[]) => ts.slice(0, 3).some((t) => coverage(q, t.title, t.artist) >= 0.99);
  if (labs.length && good(labs)) return labs;
  // Labs missed some words (typo / partial word): add a fuzzy MusicBrainz search and merge, best word-coverage first.
  try {
    const d = await mb('recording', { query: fuzzyRecordingQuery(q), limit: 40 }, o);
    const extra = rankRecordings(q, d.recordings);
    const seen = new Set<string>();
    const merged = [...labs, ...extra].filter((t) => { const k = norm(t.title) + '|' + norm(t.artist); return !seen.has(k) && !!seen.add(k); });
    const scored = merged.map((t, i) => ({ t, sc: coverage(q, t.title, t.artist) * 100 - i * 0.5 - (isNoise(t.title) && !NOISE.test(q) ? 30 : 0) }));
    scored.sort((a, b) => b.sc - a.sc);
    if (scored.length && scored[0].sc >= 50) return scored.map((x) => x.t).slice(0, 25);
  } catch {}
  if (labs.length) return labs;
  const qw = norm(q).split(' ').filter(Boolean);
  if (qw.length > 1) {
    const arts = (await mb('artist', { query: q, limit: 5 }, o)).artists || [];
    const hit = arts.find((a: any) => {
      const aw = norm(a.name).split(' ').filter(Boolean);
      return aw.length > 0 && aw.length < qw.length && aw.every((w) => qw.includes(w));
    });
    if (hit) {
      const skip = new Set(norm(hit.name).split(' '));
      const rest = qw.filter((w) => !skip.has(w)).join(' ');
      const d = await mb('recording', { query: `recording:(${rest}) AND arid:${hit.id}`, limit: 50 }, o);
      const ranked = rankRecordings(q, d.recordings);
      if (ranked.length) return ranked;
    }
  }
  return rankRecordings(q, (await mb('recording', { query: q, limit: 50 }, o)).recordings);
}

// Versions people rarely mean unless they type the word: covers, remixes, karaoke, live takes...
// (This used to contain raw backspace bytes instead of \b, so it never matched anything.)
const NOISE = /\b(cover|karaoke|tribute|instrumental|re-?mix|(?<!original )mix|live|acoustic|piano|lullaby|8d|slowed|sped up|nightcore|reverb|bass boosted)\b/i;
/** A song title is a "version" when the noise word sits in its (...), [...] or " - ..." suffix ("Karma Police (Live)"), not in the name itself ("Live Forever").
 *  `extra` (album name, disambiguation) is checked whole. */
const isNoise = (title: string, extra = '') =>
  NOISE.test(((title || '').match(/\(.*?\)|\[.*?\]|\{.*?\}|\s[-–—]\s.*$/g) || []).join(' ') + ' ' + extra);
/** Album names that mark a whole release as covers / live / kids' versions (a plain word like "Piano Man" is fine). */
const ALBUM_NOISE = /\b(live (at|from|in|on)|unplugged|lullaby|lullabies|karaoke|tribute|instrumentals?|covers|renditions|8d audio|slowed|nightcore)\b/i;

/** MusicBrainz ranks by text only, so re-rank: boost artist-in-query, demote covers/karaoke/remixes, drop duplicates. */
function rankRecordings(q: string, recs: any[]): Track[] {
  const qn = norm(q), qw = new Set(qn.split(' '));
  const wantsNoise = NOISE.test(q);
  const seen = new Set<string>();
  const scored = (recs || []).map((r) => {
    const artist = credit(r['artist-credit']);
    const aw = norm(artist).split(' ').filter(Boolean);
    let score = r.score || 0;
    if (aw.length && aw.every((w) => qw.has(w))) score += 60;      // whole artist name appears in the query
    else if (aw.some((w) => qw.has(w))) score += 20;
    if (norm(r.title) === qn || qn.includes(norm(r.title))) score += 15;
    if (!wantsNoise && isNoise(r.title, r.disambiguation || '')) score -= 60;
    if (!(r.releases || []).length) score -= 15;
    return { r, score, key: norm(r.title) + '|' + norm(artist) };
  }).sort((a, b) => b.score - a.score);
  return scored.filter((x) => !seen.has(x.key) && !!seen.add(x.key)).slice(0, 25).map((x) => trackFromRecording(x.r));
}

const artistGroup = (a: any): Group => ({
  id: a.id, kind: 'artist', title: a.name,
  sub: [a.type, a.country, a.disambiguation].filter(Boolean).join(' • ') || 'Artist', art: '',
});

export type SearchAll = {
  top: { track?: Track; artist?: Group }; songs: Track[]; artists: Group[]; albums: Group[];
  /** The same with what takes longer to find: albums, and more songs of the artist. */ later?: Promise<SearchAll | undefined>;
};

/** Shows what a search finds later on, as it arrives. */
export async function follow(r: SearchAll, show: (r: SearchAll) => void): Promise<void> {
  for (let next = await r.later; next; next = await next.later) show(next);
}

/** Spotify-style "All" search: a Top result, then Songs, Artists and Albums sections. */
export function searchAll(q: string): Promise<SearchAll> {
  return searchCache.get(searchKey('all', q)) ?? keepAll(q, nextSearch(), false);
}
/** `final`: these are the words, not the start of some. */
function keepAll(q: string, gen: number, final: boolean): Promise<SearchAll> {
  const key = searchKey('all', q), hit = searchCache.get(key);
  if (hit) return hit;
  let kept: Promise<SearchAll>;
  const p = kept = cachedSearch(key, gen, () => searchAllNow(q, { gen }, final));
  p.then((r) => follow(r, (all) => { if (searchCache.get(key) === kept) searchCache.set(key, kept = Promise.resolve(all)); })).catch(() => {});
  return p;
}
/** Starts a search before it is asked for: while the finger is still on it, or once the typing pauses. */
export const expectSearch = (q: string): void => { if (tidy(q).length > 1) void searchAll(q).catch(() => {}); };
const soon = <T,>(p: Promise<T>, ms: number): Promise<T | undefined> => Promise.race([p, sleep(ms).then(() => undefined)]);

async function searchAllNow(q: string, o: MbOpts, final = false): Promise<SearchAll> {
  const hints = final ? Promise.resolve([]) : suggest(q);
  const typed = norm(q), whole = (full: string) => keepAll(full, o.gen ?? searchGen, true);
  // the last word is still being typed: what it becomes is most likely what will be shown, so it is searched for right away
  if (!final) void hints.then((l) => { const s = typed.length > 2 && ending(typed, l); if (s) void whole(s).catch(() => {}); });
  const people = ytArtists(q).catch(() => [] as Group[]), records = ytAlbums(q).catch(() => [] as Group[]);
  const card = verome('/api/search', { q, fallback: 0 }).then((d) => (d.results || []).find((x: any) => x.isTopResult)).catch(() => undefined);
  // the artist's name was searched for, most likely: their page is fetched while the rest arrives
  void people.then((a) => { if (a[0] && sameName(q, a[0].title)) void artistData(a[0].id).catch(() => {}); });
  const songs = await ytSongs(q).catch(() => [] as Track[]);
  // One slow answer out of four does not hold back the songs.
  const [artists, best] = await Promise.all(songs.length ? [soon(people, 250), soon(card, 250)] : [people, card]);
  const full = final ? '' : await completed(q, [...headlines(songs), ...(artists ?? []).slice(0, 2).map((a) => a.title)], soon(hints, 600).then((x) => x ?? []));
  if (full) {
    const better = whole(full), quick = await soon(better, songs.length ? 700 : 20_000);
    return quick ?? { ...arrange(q, songs, artists ?? [], best), later: better.catch(() => undefined) }; // slow today: what there is, meanwhile
  }
  if (!songs.length && !artists?.length) return searchAllElsewhere(q, o);
  const later = (async (): Promise<SearchAll> => {
    const [who, top, albums] = await Promise.all([people, card, records]);
    const found = arrange(q, songs, who, top), artist = found.top.artist;
    if (artist) {
      // An album search for an artist's name returns odd singles and live cuts; their own page lists the real albums.
      const own = await artistData(artist.id).then((d) => recordsOf(d, artist.title)).catch(() => [] as Group[]);
      return { ...found, albums: (own.length ? own : albums).slice(0, 10) };
    }
    const more = coversOf(songs).length ? await ytSongs(firstArtist(songs[0].artist)).catch(() => [] as Track[]) : [];
    return { ...arrange(q, songs, who, top, more), albums: albums.slice(0, 8) };
  })();
  return { ...arrange(q, songs, artists ?? [], best), later };
}
/** A song's title mostly finds covers of it. These are they, when there are more than two. */
function coversOf(songs: Track[]): Track[] {
  const by = norm(firstArtist(songs[0]?.artist ?? '')), title = norm(songs[0]?.title ?? '');
  const covers = title ? songs.filter((t) => norm(t.title).startsWith(title) && norm(firstArtist(t.artist)) !== by) : [];
  return covers.length > 2 ? covers : [];
}
/** What was found, the way it is shown. `more`: other songs of the artist of the best match, for the places of its many covers;
 * until they are known those places stay empty. */
function arrange(q: string, songs: Track[], artists: Group[], card: any, more?: Track[]): SearchAll {
  const first = artists[0], hit = songs[0];
  // One entry per name, and no faceless look-alike channels ("Juice WRLD Type Beat").
  const names = new Set<string>();
  const people = artists.filter((a, i) => { const k = norm(a.title) || a.title; return (i === 0 || (!!a.art && !/\btype beats?\b/i.test(a.title))) && !names.has(k) && !!names.add(k); }).slice(0, 6);
  // The artist is the top result when YouTube Music says so, or when the search is their name and not also the top song's title.
  const isArtist = !!first && (card?.resultType === 'artist' ? sameName(card.title || '', first.title)
    : sameName(q, first.title) && !(songs[0] && sameName(q, songs[0].title)));
  if (isArtist || !hit) return { top: { artist: first }, songs: songs.slice(0, 8), artists: people, albums: [] };
  // Of the covers keep two, after the artist's other popular songs (the Songs filter still lists every version).
  const by = norm(firstArtist(hit.artist)), title = norm(hit.title), covers = coversOf(songs);
  const others = (more ?? []).filter((t) => norm(t.artist).includes(by) && !songs.some((x) => x.id === t.id || norm(x.title) === norm(t.title)));
  const list = !covers.length ? songs : !more ? [hit] : [hit, ...others.slice(0, 4), ...songs.filter((t) => t !== hit && !covers.includes(t)), ...covers.slice(0, 2)];
  // Only artists who are on these songs, not channels that merely share the song's name.
  const credited = norm(list.slice(0, 8).map((t) => t.artist).join(' '));
  const known = people.filter((a) => norm(a.title) !== title && credited.includes(norm(a.title)));
  return { top: { track: hit }, songs: list.slice(0, 8), artists: known.length ? known : people.slice(0, 3), albums: [] };
}

async function searchAllElsewhere(q: string, o: MbOpts): Promise<SearchAll> {
  const qn = norm(q);
  const [artistsRaw, songs, itArtists, albumList] = await Promise.all([
    mb('artist', { query: q, limit: 5 }, o).then((d) => d.artists || []).catch(() => []),
    searchSongsElsewhere(q, o).catch(() => [] as Track[]),
    itunes(q, 'musicArtist', 8),
    // Apple's albums when it has any; only then spend a MusicBrainz request (1/second) on release groups.
    itunes(q, 'album', 16).then(async (it): Promise<Group[]> => it.length ? it.map(itunesAlbum)
      : ((await mb('release-group', { query: q, limit: 8 }, o).catch(() => ({})))['release-groups'] || []).map(albumGroup)),
  ]);
  const qset = new Set(qn.split(' ').filter(Boolean));
  const qwArr = [...qset];
  const inQuery = (name: string) => { const w = norm(name).split(' ').filter(Boolean); return w.length > 0 && w.every((x) => qset.has(x) || qwArr.some((y) => softWord(y, x))); };
  // "song artist" / "artist song": when an artist's name is inside the query, show that artist (not same-named songs) and put their albums first.
  const namedAll = artistsRaw.filter((a: any) => inQuery(a.name));
  const best = namedAll[0]?.score ?? 0;
  const bestWords = new Set(norm(namedAll[0]?.name || '').split(' '));
  const leftover = qn.split(' ').filter((w) => !bestWords.has(w)).join(' ');
  const named = namedAll.filter((a: any, i: number) => (a.score ?? 0) >= best - 5 && (i === 0 || norm(a.name) !== leftover));  // drop an artist that is just the song title  // the song's own title can also match an artist name; keep only the best-scored
  let artists: Group[] = (named.length ? named : artistsRaw).map(artistGroup);
  // Spotify-like artist list from Apple; keep MusicBrainz ids/photos where the same artist exists there, else resolve the id when opened.
  if (itArtists.length) {
    const mbByName = new Map<string, any>(artistsRaw.map((a: any) => [norm(a.name), a]));
    artists = itArtists.filter((a: any) => a.artistName).map((a: any): Group => {
      const m = mbByName.get(norm(a.artistName));
      return m ? artistGroup(m) : { id: '', kind: 'artist', title: a.artistName, sub: a.primaryGenreName || 'Artist', art: '' };
    });
  }
  // A typo'd artist ("radiohed") may not come back from the artist search: surface the top song's artist instead.
  const topSong = songs[0];
  if (topSong && coverage(q, topSong.title, topSong.artist) >= 0.99 && !artists.some((a) => softWord(norm(a.title).split(' ')[0], norm(topSong.artist).split(' ')[0]) && norm(a.title) === norm(topSong.artist))) {
    const id = topSong.artistId || (await findArtistId(topSong.artist, o).catch(() => undefined));
    if (id) artists = [artistGroup({ id, name: topSong.artist }), ...artists.filter((a) => a.id !== id)];
  }
  // The query is an artist's name -> artist is the top result; otherwise the best-matching song is.
  const exact = artists.find((a) => norm(a.title) === qn);
  const songIsQuery = !!songs[0] && norm(songs[0].title) === qn;  // "bang bang": the famous song beats an obscure artist of that name
  const top = exact && !songIsQuery ? { artist: exact } : songs[0] ? { track: songs[0] } : artists[0] ? { artist: artists[0] } : {};
  return { top, songs: songs.slice(0, exact ? 5 : 5), artists: artists.slice(0, 5), albums: sortAlbums(albumList, named.map((a: any) => a.name)).slice(0, 8) };
}

/** Albums by an artist named in the query first, remix/karaoke/tribute releases last, duplicates dropped; otherwise keep the source's order. */
function sortAlbums(list: Group[], artistNames: string[]): Group[] {
  const names = artistNames.map(norm);
  const seen = new Set<string>();
  const rank = (g: Group) => {
    const by = norm(g.sub.split(' • ')[0] || '');
    return (names.length && !names.some((n) => by.includes(n)) ? 1 : 0) + (isNoise(g.title) || ALBUM_NOISE.test(g.title) ? 2 : 0);
  };
  return list
    .filter((g) => { const k = norm(g.title) + '|' + norm(g.sub.split(' • ')[0] || ''); return !seen.has(k) && !!seen.add(k); })
    .map((g, i) => ({ g, k: rank(g) * 1000 + i })).sort((a, b) => a.k - b.k).map((x) => x.g);
}

const itunesAlbum = (x: any): Group => ({
  id: 'it:' + x.collectionId, kind: 'album', title: x.collectionName,
  sub: `${x.artistName} • ${x.collectionType === 'Album' ? 'Album' : 'Release'} ${x.releaseDate?.slice(0, 4) || ''}`.trim(),
  art: (x.artworkUrl100 || '').replace('100x100', '300x300'),
});

const albumGroup = (x: any): Group => ({
  id: x.id, kind: 'album', title: x.title,
  sub: `${credit(x['artist-credit'])} • ${x['primary-type'] || ''} ${x['first-release-date']?.slice(0, 4) || ''}`.trim(),
  art: artUrl('release-group', x.id),
});

export async function artistAlbums(id: string): Promise<Group[]> {
  const d = await mb('release-group', { artist: id, type: 'album', limit: 50 });
  return (d['release-groups'] as any[])
    .sort((a, b) => (b['first-release-date'] || '').localeCompare(a['first-release-date'] || ''))
    .map(albumGroup);
}

export async function albumTracks(rgId: string): Promise<Track[]> {
  if (rgId.startsWith('MPREb_')) {
    const d = await verome('/api/albums/' + encodeURIComponent(rgId));
    const by = d.artist?.name || '', art = hqArt(d.album?.thumbnail);
    return ((d.tracks || []) as any[]).filter((x) => x.videoId).map((x): Track => (notePlays(x), {
      id: x.videoId, yt: x.videoId, title: x.title, artist: by, album: d.album?.title || '', art, ms: durSecs(x.duration) * 1000, rgId,
      ...(d.artist?.browseId ? { artistId: d.artist.browseId, artists: [{ name: by, id: d.artist.browseId }] } : {}),
    }));
  }
  if (rgId.startsWith('it:')) {
    const r = await fetch(`https://itunes.apple.com/lookup?id=${rgId.slice(3)}&entity=song`);
    const rows: any[] = (await r.json()).results || [];
    return rows.filter((x) => x.wrapperType === 'track' && x.kind === 'song').map(itunesTrack);
  }
  const q = { 'release-group': rgId, inc: 'recordings+artist-credits', limit: 1 };
  // Prefer an official release; fall back to any release (e.g. promo-only or bootleg-only groups).
  let rel = (await mb('release', { ...q, status: 'official' })).releases?.[0];
  if (!rel) rel = (await mb('release', q)).releases?.[0];
  if (!rel) return [];
  return rel.media.flatMap((m: any) => m.tracks.map((t: any) => trackFromMedia(rel, t)));
}

/* ---------- ListenBrainz ---------- */
async function lb(path: string, opts: { token?: string; body?: unknown } = {}): Promise<any> {
  const r = await fetch(LB + path, {
    method: opts.body ? 'POST' : 'GET',
    headers: {
      ...(opts.token ? { Authorization: 'Token ' + opts.token } : {}),
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (r.status === 204) return {};
  if (!r.ok) throw new Error(`ListenBrainz error ${r.status}`);
  return r.json();
}

/* ---------- Lyrics (LRCLib) ---------- */
/** words: seconds after `t` at which each word is sung, when somebody has timed them; ends: when the line is over, likewise */
export type LyricLine = { t: number; text: string; words?: number[]; ends?: number };
/** synced: time-stamped lines (empty when only plain text exists); seconds: length of the recording the lyrics were timed against */
export type Lyrics = {
  synced: LyricLine[]; plain: string; seconds?: number; script: Script; /** who gave them, when it has to be named */ source?: string;
  /** The same song typed out in other letters by people, timed for the same recording. */
  typed: Partial<Record<Script, LyricLine[]>>;
};
/** The letters these lyrics can be shown in, their own first. */
export const lyricScripts = (l: Lyrics): Script[] =>
  [l.script, ...(['latin', 'deva'] as Script[]).filter((x) => x !== l.script && (l.typed[x] || canConvert(l.script, x)))];
export function lyricsIn(l: Lyrics, to: Script): Lyrics {
  if (to === l.script || !lyricScripts(l).includes(to)) return l;
  const change = (x: string) => convertLine(x, l.script, to);
  return { ...l, synced: l.typed[to] ?? l.synced.map((x) => ({ ...x, text: change(x.text) })), plain: l.plain.split('\n').map(change).join('\n') };
}
type LrcCand = { duration?: number; syncedLyrics?: string; plainLyrics?: string; timed?: TimedLine[]; source?: string };
const lyricsCache = new Map<string, Promise<LrcCand[]>>();
/** Those that are here, by song: they can be shown without waiting for anything. */
const lyricsHere = new Map<string, LrcCand[]>();
/** The lyrics of the latest songs stay on the device, each under a name of its own. */
const WORDS = 'mujik.timed2', WORDS_KEPT = 60;
/** Those from versions that did not know, or found fewer of, the times of single words (1.1.96). */
const dropOld = () => AsyncStorage.getAllKeys().then((all) => AsyncStorage.multiRemove(all.filter((k) => /^mujik\.(words|timed)(\.|$)/.test(k)))).catch(() => {});
let kept: Promise<string[]> | undefined;
const keptWords = () => (kept ??= AsyncStorage.getItem(WORDS).then((v) => JSON.parse(v || '[]') as string[]).catch(() => []));
async function keepWords(id: string, cands: LrcCand[], anew = false) {
  const ids = await keptWords();
  if (ids[0] === id && !anew) return;
  if (!ids.length) void dropOld();
  const all = [id, ...ids.filter((x) => x !== id)];
  kept = Promise.resolve(all.slice(0, WORDS_KEPT));
  await Promise.all(all.slice(WORDS_KEPT).map((x) => AsyncStorage.removeItem(`${WORDS}.${x}`)));
  await AsyncStorage.setItem(`${WORDS}.${id}`, JSON.stringify(cands.filter((c) => c.syncedLyrics).sort((a, b) => Number(!!b.timed) - Number(!!a.timed)).slice(0, 6)));
  await AsyncStorage.setItem(WORDS, JSON.stringify(all.slice(0, WORDS_KEPT)));
}
const wordsOf = async (id: string): Promise<LrcCand[] | null> => ((await keptWords()).includes(id) ? AsyncStorage.getItem(`${WORDS}.${id}`).then((v) => (v ? JSON.parse(v) : null)).catch(() => null) : null);

function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  for (const row of lrc.split(/\r?\n/)) {
    const m = row.match(/^\s*((?:\[\d+:\d+(?:\.\d+)?\])+)\s*(.*)$/);
    if (!m) continue;
    for (const ts of m[1].matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) out.push({ t: Number(ts[1]) * 60 + Number(ts[2]), text: m[2].trim() });
  }
  return out.sort((a, b) => a.t - b.t);
}
const linesOf = new WeakMap<LrcCand, LyricLine[]>();
/** The lines of one version, with the times of their words where there are any: those come with lines of their own. */
function timedLines(c: LrcCand): LyricLine[] {
  const had = linesOf.get(c);
  if (had) return had;
  const lines = c.timed?.flatMap(([text, start, lasts, ...words], i, all): LyricLine[] => {
    const t = start / 100, ends = lasts / 100, next = all[i + 1];
    const line: LyricLine = { t, text, ...(words.length === text.split(/\s+/).length ? { words: words.map((v) => v / 100) } : {}), ...(lasts ? { ends } : {}) };
    return next && lasts && next[1] / 100 - t - ends > 4 ? [line, { t: t + ends + 0.5, text: '' }] : [line]; // music only
  }).sort((a, b) => a.t - b.t) ?? parseLrc(c.syncedLyrics!);
  linesOf.set(c, lines);
  return lines;
}

let lrclibFree = 0; // when it may be asked again
/** LRCLib limits how often one connection may ask, and says how long to stay away; asking sooner could get the listener shut out. */
async function lrclib(params: Record<string, string>): Promise<LrcCand[]> {
  if (Date.now() < lrclibFree) throw new Error('LRCLib is busy');
  const ctl = new AbortController();
  const done = after(12000, () => ctl.abort());
  try {
    const r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams(params), { signal: ctl.signal, headers: Platform.OS === 'web' ? undefined : { 'User-Agent': 'MusicApp v1.1' } });
    if (r.status === 429) lrclibFree = Date.now() + (Number(r.headers.get('retry-after')) || 30) * 1000 * (1 + Math.random() * 0.3);
    if (!r.ok) throw new Error(`LRCLib ${r.status}`);
    const d = await r.json();
    return (Array.isArray(d) ? d : []).filter((c: LrcCand) => c.syncedLyrics || c.plainLyrics?.trim())
      .map((c: LrcCand & { lyricsfile?: string }): LrcCand => ({ duration: c.duration, syncedLyrics: c.syncedLyrics, plainLyrics: c.plainLyrics, timed: readTimed(c.lyricsfile) }));
  } finally { done(); }
}
/** Every version of the song, asked for directly. Film songs are filed under the composer, a singer or both. */
async function lrclibAll(title: string, artists: string[], secs: number): Promise<LrcCand[]> {
  const found: LrcCand[] = [], fits = (c: LrcCand) => !!c.syncedLyrics && Math.abs((c.duration || 0) - secs) <= 2;
  // those with word times may be filed under somebody else
  const byTitle = lrclib({ track_name: bareTitle(title) }).catch((): LrcCand[] => []);
  for (const artist of artists) {
    try { found.push(...await lrclib({ track_name: title, artist_name: artist })); } catch (e) { if (found.length) break; throw e; }
    if (found.some(fits)) break;
  }
  const known = found.filter(fits);
  if (known.length && !known.some((c) => c.timed)) found.push(...(await byTitle).filter((c) => c.timed && fits(c) && known.some((k) => sameTiming(k.syncedLyrics, c.syncedLyrics))));
  return found.length ? found : lrclib({ q: `${bareTitle(title)} ${artists[0]}` });
}
/** The same by way of our own server, which keeps the answers it has been given. */
async function ownLyrics(title: string, artists: string[], secs: number, id = ''): Promise<LrcCand[]> {
  const r = await verome('/api/lyrics', { title, artist: artists[0], ...(artists[1] ? { others: artists.slice(1).join('|') } : {}), ...(secs > 0 ? { duration: Math.round(secs) } : {}), timed: 2, ...(id ? { id } : {}) }, 16_000); // `timed`: not an answer kept from before there were as many
  if (Array.isArray(r?.results)) return r.results;
  if (!r?.success) throw new Error('Lyrics unavailable');
  return [r];
}
/** Whichever of two sources answers first. The second one is only asked when the first one fails, or takes longer than `wait`. */
function eitherOf<T>(one: Promise<T>, two: () => Promise<T>, wait: number): Promise<T> {
  let second: Promise<T> | undefined;
  const ask = () => (second ??= two());
  return new Promise((resolve, reject) => {
    const cancel = after(wait, () => { ask().then(resolve, () => {}); });
    one.then((x) => { cancel(); resolve(x); }, () => { cancel(); ask().then(resolve, reject); });
  });
}
const bareTitle = (x: string) => x.replace(/\s*[([].*$|\s+[-–]\s.*$/, '') || x;

/** The version whose first and middle lines start closest to the median of all versions (ties: closest length). */
function typical(cands: LrcCand[]): { c: LrcCand; lines: LyricLine[] } | undefined {
  const all = cands.map((c) => ({ c, lines: timedLines(c) })).filter((x) => x.lines.length);
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const marks = (l: LyricLine[]) => [l.find((x) => x.text)?.t ?? 0, l[Math.floor(l.length / 2)].t];
  const mid = [0, 1].map((k) => median(all.map((x) => marks(x.lines)[k])));
  const off = (l: LyricLine[]) => marks(l).reduce((sum, t, k) => sum + Math.abs(t - mid[k]), 0);
  const best = [...all].sort((a, b) => off(a.lines) - off(b.lines))[0];
  if (!best || best.lines.some((l) => l.words)) return best;
  // One that says when each word is sung is worth more, as long as it has the same words at about the same moments.
  return all.filter((x) => x.lines.some((l) => l.words)).map((x) => ({ x, by: wordingApart(best.c.syncedLyrics, x.c.syncedLyrics) })).filter(({ by }) => by < Infinity).sort((a, b) => a.by - b.by)[0]?.x ?? best;
}

/**
 * Lyrics for the song, timed against the recording that is actually playing.
 * `playing` is the length in seconds of the audio being played: LRCLib holds many versions of a song, and lyrics timed for
 * a version of a different length drift out of sync, so only a version within a few seconds of it is used as synced.
 */
export async function getLyrics(t: Track, playing = 0): Promise<Lyrics | null> {
  let hit = lyricsCache.get(t.id);
  if (!hit) {
    hit = wordsOf(t.id).then((c) => {
      if (!c?.length) return askLyrics(t, playing);
      // somebody may have timed its words since: for the next time it is played
      if (!c.some((x) => x.timed)) after(8000, () => { askLyrics(t, playing).then((x) => (x.some((y) => y.timed) ? keepWords(t.id, x, true) : undefined)).catch(() => {}); });
      return c;
    }).then((c) => {
      lyricsHere.set(t.id, c);
      if (c.some((x) => x.syncedLyrics)) void keepWords(t.id, c).catch(() => {});
      return c;
    });
    lyricsCache.set(t.id, hit);
    hit.catch((e) => { lyricsCache.delete(t.id); note(`lyrics failed: ${(e as Error)?.message ?? e}`); }); // network failure: allow a retry
  }
  return pickLyrics(await hit, t, playing);
}
/** The same if they are here already; undefined when they still have to be fetched. */
export function lyricsNow(t: Track, playing = 0): Lyrics | null | undefined {
  const here = lyricsHere.get(t.id);
  return here && pickLyrics(here, t, playing);
}
function askLyrics(t: Track, playing: number): Promise<LrcCand[]> {
  const title = t.title.replace(/\s*[([][^)\]]*\b(from|feat|ft|with|movie|film|remix|version|remaster(ed)?|soundtrack|official)\b.*?[)\]]|\s+[-–]\s.*\b(from|version|remaster(ed)?|edit)\b.*$|[\s:–-]*\btitle (track|song)\b/gi, '').trim() || t.title;
  const artists = [...new Set((t.artists?.length ? t.artists.map((a) => a.name) : t.artist.split(/,| & /)).map((a) => a.trim()).filter(Boolean))].slice(0, 3);
  const secs = playing || t.ms / 1000;
  const own = ownLyrics(title, artists, secs, t.yt);
  return eitherOf(own, async () => {
    const found = await lrclibAll(title, artists, secs);
    // our server also knows songs that nobody has timed there: a text without times is only shown when it has nothing better
    return found.some((c) => c.syncedLyrics && (!secs || Math.abs((c.duration || 0) - secs) <= 2)) ? found : own.catch(() => found);
  }, 2500);
}
const picked = new WeakMap<LrcCand[], Map<string, Lyrics>>(); // the same choice is the same object, so a page that shows it stays as it is
function pickLyrics(cands: LrcCand[], t: Track, playing: number): Lyrics | null {
  const same = (key: string, make: () => Lyrics) => {
    let made = picked.get(cands);
    if (!made) picked.set(cands, (made = new Map()));
    if (!made.has(key)) made.set(key, make());
    return made.get(key)!;
  };
  const target = playing > 0 ? playing : t.ms / 1000;
  const gap = (c: LrcCand) => (target > 0 && c.duration ? Math.abs(c.duration - target) : 0);
  const byGap = [...cands].sort((a, b) => gap(a) - gap(b));
  // Uploads of the same length still disagree, and some are badly timed: take the one the others agree with.
  let timed = byGap.filter((c) => c.syncedLyrics && gap(c) <= 2);
  if (!timed.length) timed = byGap.filter((c) => c.syncedLyrics && gap(c) <= 6).slice(0, 1);
  const withWords = timed.filter((c) => c.timed).map(timedLines);
  // Another version of this recording may know when the words are sung: spelt differently, or written in other letters.
  const borrow = (lines: LyricLine[]) => (!withWords.length || lines.some((l) => l.words) ? lines : lines.map((l) => {
    const n = l.text.split(/\s+/).length, from = l.text && withWords.flatMap((x) => x.filter((y) => y.words?.length === n && Math.abs(y.t - l.t) <= 0.5)).sort((a, b) => Math.abs(a.t - l.t) - Math.abs(b.t - l.t))[0];
    return from ? { ...l, words: from.words, ends: from.ends } : l;
  }));
  const synced = typical(timed);
  if (synced) {
    const textScript = (c: LrcCand) => lettersOf(c.plainLyrics || c.syncedLyrics!.replace(/\[.*?\]/g, ''));
    const script = textScript(synced.c), typed: Lyrics['typed'] = {}, others: number[] = [];
    for (const x of ['latin', 'deva'] as Script[]) {
      const alike = x === script ? undefined : typical(timed.filter((c) => textScript(c) === x));
      // about as many lines, or it is another edit of the song (or a few words of it)
      if (alike && Math.abs(alike.lines.length - synced.lines.length) <= synced.lines.length * 0.25) { typed[x] = borrow(alike.lines); others.push(cands.indexOf(alike.c)); }
    }
    return same([cands.indexOf(synced.c), ...others, withWords.length].join(), () => ({ synced: borrow(synced.lines), plain: (synced.c.plainLyrics || synced.lines.map((l) => l.text).join('\n')).trim(), seconds: synced.c.duration, script, typed, source: synced.c.source }));
  }
  const plain = byGap.find((c) => c.plainLyrics?.trim() || c.syncedLyrics);
  if (!plain) return null;
  return same(`plain ${cands.indexOf(plain)}`, () => {
    const text = (plain.plainLyrics || parseLrc(plain.syncedLyrics || '').map((l) => l.text).join('\n')).trim();
    return { synced: [], plain: text, seconds: plain.duration, script: lettersOf(text), typed: {} };
  });
}
/* ---------- Artist stats (subscribers + bio from Verome / YouTube Music) ---------- */
export type ArtistInfo = { subscribers?: string; about?: string };
const infoCache = new Map<string, Promise<ArtistInfo>>();

/** `id` may be a YouTube Music channel id (UC…) or a MusicBrainz id; for the latter the artist is found by exact name. */
export function artistInfo(id: string, name: string): Promise<ArtistInfo> {
  const key = id || norm(name);
  const hit = infoCache.get(key);
  if (hit) return hit;
  const p = (async (): Promise<ArtistInfo> => {
    let ch = id.startsWith('UC') ? id : '';
    if (!ch) {
      const r = (await verome('/api/search', { q: name, filter: 'artists' })).results as any[] | undefined;
      ch = (r || []).find((x) => x.browseId && norm(x.title || '') === norm(name))?.browseId || '';
    }
    if (!ch) return {};
    const a = (await artistData(ch)).artist;
    const about = ((a?.description as string) || '').replace(/\s*From Wikipedia.*$/s, '').trim();
    return { subscribers: a?.subscribers || undefined, about: about || undefined };
  })().catch(() => ({}));
  infoCache.set(key, p);
  return p;
}
/* ---------- Songs like a song ----------
 * Where suggestions come from; which of them suit the listener is decided in taste.ts.
 */
const JUNK = /\b(full video|lyrical|lyric video|official video|jukebox|mashup|status|reaction|trailer|teaser|making of|behind the scenes|nonstop|non stop|1 hour|slowed|reverb|8d)\b/i;
// Styled-unicode uploads ("𝗡𝗘𝗪 𝗦𝗢𝗡𝗚") are re-uploads, not the song.
const FANCY = /[\uD835\uD83C]/;
const firstArtist = (a: string) => (a.split(/,| & | feat\.? | x /i)[0] || a).trim();
export const scriptOf = (s: string) =>
  /[\u0900-\u097F]/.test(s) ? 'devanagari' : /[\u0A00-\u0A7F]/.test(s) ? 'gurmukhi' : /[\u0B80-\u0BFF]/.test(s) ? 'tamil' : /[\u0C00-\u0C7F]/.test(s) ? 'telugu'
  : /[\uAC00-\uD7AF]/.test(s) ? 'hangul' : /[\u3040-\u30FF\u4E00-\u9FFF]/.test(s) ? 'cjk' : 'latin';

const genreCache = new Map<string, Promise<string>>();
/** Genre of an artist from Apple's catalogue ("Pop", "Bollywood", "Hip-Hop/Rap"...); '' when unknown. */
export function artistGenre(name: string): Promise<string> {
  const k = norm(name);
  if (!k) return Promise.resolve('');
  let p = genreCache.get(k);
  if (!p) {
    p = itunes(name, 'musicArtist', 3).then((r) => {
      const hit = r.find((x: any) => norm(x.artistName || '') === k) || r[0];
      return String(hit?.primaryGenreName || '').toLowerCase();
    }).catch(() => '');
    genreCache.set(k, p);
  }
  return p;
}

/** The YouTube Music id of a song that came from another catalogue. */
async function musicId(t: Track): Promise<string> {
  if (t.yt) return t.yt;
  if (/^[\w-]{11}$/.test(t.id)) return t.id;
  const hits = await tasteSongs(`${t.title} ${firstArtist(t.artist)}`, 4).catch(() => [] as Track[]);
  const a = norm(t.title);
  return hits.find((x) => { const b = norm(x.title); return !!a && !!b && (a.includes(b) || b.includes(a)); })?.yt || '';
}
const radioCache = new Map<string, Promise<Track[]>>();
/** Songs that go well with this one (YouTube Music's own radio for it), best first; empty when there is none. */
export async function songRadio(seed: Track): Promise<Track[]> {
  const id = await musicId(seed);
  if (!id) return [];
  const hit = radioCache.get(id);
  if (hit) return hit;
  const own = norm(seed.title);
  const p = verome('/api/song_radio', { videoId: id }).then((d) => {
    const seen = new Set([own]);
    return ((d.results || []) as any[]).filter((x) => x.videoId && x.title).map(veromeTrack)
      // no 1-minute cuts, long mixes, re-uploads, or another version of a song already in the list
      .filter((t) => !(t.ms && (t.ms < 100_000 || t.ms > 900_000)) && !FANCY.test(t.title) && !JUNK.test(t.title) && (!isNoise(t.title) || isNoise(seed.title)))
      .filter((t) => { const k = norm(t.title) || t.title; return !seen.has(k) && !!seen.add(k); });
  });
  radioCache.set(id, p);
  if (radioCache.size > 40) radioCache.delete(radioCache.keys().next().value!);
  p.then((r) => { if (!r.length) radioCache.delete(id); }, () => radioCache.delete(id));
  return p;
}

/** The radios of these songs, as far as they have been fetched already. */
export async function knownRadios(ids: string[]): Promise<Track[][]> {
  return Promise.all(ids.flatMap((id) => { const r = radioCache.get(id); return r ? [r.catch(() => [])] : []; }));
}

/** Songs that go with `seed`; `at` is how far down the list they are (0 = the best match). `artists`: whose songs to add when the seed has no radio. */
export async function songsLike(seed: Track, artists: string[] = []): Promise<{ t: Track; at: number }[]> {
  const radio = await songRadio(seed).catch(() => [] as Track[]);
  if (radio.length >= 6) return radio.map((t, at) => ({ t, at }));
  // No radio for this song: gather songs by artist and genre instead.
  const seedArtist = firstArtist(seed.artist), genre = await artistGenre(seedArtist);
  const found = new Map<string, { t: Track; at: number }>();
  const add = (t: Track, at: number) => {
    if (!t.id || !t.title || t.id === seed.id || FANCY.test(t.title) || JUNK.test(t.title) || (isNoise(t.title) && !isNoise(seed.title))) return;
    const key = norm(t.title) + '|' + norm(firstArtist(t.artist)), old = found.get(key);
    if (!old || at < old.at) found.set(key, { t, at });
  };
  const id = await musicId(seed);
  await Promise.all([
    id && verome('/api/related/' + encodeURIComponent(id)).then((d) => ((d.data || []) as any[]).forEach((x, i) => add({
      id: x.videoId, yt: x.videoId, title: x.title || '',
      artist: String(x.artist || '').replace(/ - Topic$/, '').replace(/\s+\d+(\.\d+)?[KMB]$/, '').trim(), album: '', art: hqArt(x.thumbnail), ms: 0,
    }, i + (/ - Topic$/.test(x.artist || '') ? 0 : 6)))).catch(() => {}),
    ...[[`${seedArtist} songs`, 8], ...(genre ? [[`${genre} hits`, 12]] : []), ...artists.filter((a) => a !== norm(seedArtist)).map((a) => [`${a} songs`, 12])]
      .map(([q, from]) => tasteSongs(String(q), 12).then((r) => r.forEach((t, i) => add(t, Number(from) + i))).catch(() => {})),
  ]);
  return [...found.values()].sort((a, b) => a.at - b.at);
}
/** Songs for a taste query (e.g. "Hindi romantic songs") from Verome; every result already has a YouTube id. */
export async function tasteSongs(q: string, limit = 15): Promise<Track[]> {
  const d = await verome('/api/search', { q, filter: 'songs', fallback: 0 });
  const seen = new Set<string>();
  return ((d.results || []) as any[])
    .filter((x) => x.videoId && !seen.has(x.videoId) && !!seen.add(x.videoId))
    .map((x) => veromeTrack({ ...x, artist: (x.artists || []).map((a: any) => a.name).join(', ') }))
    .slice(0, limit);
}
/** Apple's genre ids: these categories have a real chart. */
const CHART_GENRES: Record<string, number> = { Pop: 14, 'Hip-Hop': 18, Electronic: 7, Rock: 21, Jazz: 11, Classical: 5, 'R&B': 15, Indie: 20 };
/** Moods have no chart, so they are described to the song search instead. */
const MOOD_QUERIES: Record<string, string> = { 'Lo-fi': 'lofi chill beats', Chill: 'chill vibes mix', Workout: 'workout gym motivation', Focus: 'instrumental focus study music' };

/** The songs of a browse category (a genre or a mood), not songs that merely have its name in the title. */
export async function categorySongs(name: string): Promise<Track[]> {
  const genre = CHART_GENRES[name];
  if (!genre) return tasteSongs(MOOD_QUERIES[name] || `${name} songs`, 40);
  try {
    const r = await fetch(`https://itunes.apple.com/in/rss/topsongs/limit=50/genre=${genre}/json`);
    const entries: any[] = [(await r.json()).feed?.entry ?? []].flat();
    const tracks = entries.map((e): Track => ({
      id: 'itunes:' + e.id.attributes['im:id'], title: e['im:name'].label, artist: e['im:artist'].label,
      album: e['im:collection']?.['im:name']?.label || '', art: (e['im:image']?.at(-1)?.label || '').replace(/\/\d+x\d+bb/, '/400x400bb'), ms: 0,
    }));
    if (tracks.length) return tracks;
  } catch { /* chart unavailable: fall back to the song search */ }
  return tasteSongs(`top ${name} songs`, 40);
}

export async function trending(): Promise<Track[]> {
  const d = await verome('/api/trending');
  if (d.success === false) throw new Error(d.error || 'Could not fetch trending');
  return ((d.tracks || []) as any[]).filter((x) => x.videoId).map(veromeTrack);
}

export type Playlist = { id: string; title: string; note: string };

export async function playlistTracks(id: string): Promise<Track[]> {
  if (id.startsWith('local:')) return getPlaylist(id.slice(6))?.tracks ?? [];
  const pl = (await lb('/playlist/' + id)).playlist;
  return (pl.track || []).map((t: any): Track => ({
    id: (t.identifier?.[0] || '').split('/').pop() || `${t.creator}|${t.title}`,
    title: t.title, artist: t.creator, album: t.album || '', art: '', ms: t.duration || 0,
  }));
}

/* ---------- Audio sources ---------- */
/** Lower case, without accents, punctuation or (bracketed) parts. Letters of every script are kept: "Beyoncé" = "beyonce", "宇多田ヒカル" stays. */
export const norm = (x: string) => x.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  .replace(/[\u0000-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u2000-\u206f\u3000-\u303f]+/g, ' ').trim();
/** The same name, however it is spaced: "A.R. Rahman" = "AR Rahman". */
const sameName = (a: string, b: string) => { const x = norm(a).replace(/ /g, ''); return !!x && x === norm(b).replace(/ /g, ''); };

/** Full-length, artist-uploaded music from Audius (no API key needed). */
const AUDIUS = 'https://api.audius.co/v1';
const AUDIUS_APP = 'app_name=Mujik';

function trackFromAudius(a: any): Track {
  return {
    id: 'audius:' + a.id, title: a.title, artist: a.user?.name || '', album: '',
    art: a.artwork?.['480x480'] || a.artwork?.['150x150'] || '', ms: (a.duration || 0) * 1000,
    url: `${AUDIUS}/tracks/${a.id}/stream?${AUDIUS_APP}`,
  };
}

async function audiusRaw(q: string, limit: number, more = ''): Promise<any[]> {
  const r = await fetch(`${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&${AUDIUS_APP}${more}`);
  if (!r.ok) throw new Error(`Audius error ${r.status}`);
  const d = await r.json();
  return (d.data || []).filter((a: any) => !a.is_delete && !a.is_unlisted && a.access?.stream !== false);
}

/** Audius songs whose artist lets anyone save the file. */
export async function audiusSearch(q: string, limit = 60): Promise<Track[]> {
  return (await audiusRaw(q, limit, '&has_downloads=true')).filter((a) => a.is_downloadable && a.access?.download).map(trackFromAudius);
}

export async function audiusTrending(limit = 20): Promise<Track[]> {
  const r = await fetch(`${AUDIUS}/tracks/trending?limit=${limit}&${AUDIUS_APP}`);
  if (!r.ok) throw new Error(`Audius error ${r.status}`);
  const d = await r.json();
  return (d.data || []).filter((a: any) => !a.is_delete && !a.is_unlisted && a.access?.stream !== false).map(trackFromAudius);
}

/** The song of a link that somebody sent (sent.ts). When it cannot be looked up, the names in the link have to do. */
export async function sentSong(s: { id: string; title: string; artist: string }): Promise<Track> {
  const named = { title: s.title, artist: s.artist, album: '', ms: 0 };
  if (s.id.startsWith('audius-')) {
    const r = await fetch(`${AUDIUS}/tracks/${s.id.slice(7)}?${AUDIUS_APP}`), a = r.ok ? (await r.json()).data : null;
    if (a) return trackFromAudius(a);
  } else if (s.id !== 'find') {
    const d = await verome(`/api/song/${s.id}`).catch(() => null);
    if (d?.song) return veromeTrack(d.song);
    if (s.title) return { ...named, id: s.id, yt: s.id, art: `https://i.ytimg.com/vi/${s.id}/hqdefault.jpg` };
  }
  if (!s.title) throw new Error('no such song');
  const want = norm(s.title), by = norm(firstArtist(s.artist));
  const hits = await tasteSongs(`${s.title} ${firstArtist(s.artist)}`, 8).catch(() => [] as Track[]);
  return hits.find((x) => norm(x.title) === want && norm(x.artist).includes(by)) ?? { ...named, id: `sent:${want}|${by}`, art: '' };
}

/** Popular songs that anyone may save, some of each kind; at most two by the same artist. */
export function freeSongs(): Promise<Track[]> {
  if (!giveaways) {
    giveaways = (async () => {
      const popular = fetch(`${AUDIUS}/tracks/trending?limit=100&${AUDIUS_APP}`).then(async (r) => ((await r.json()).data || []).filter((a: any) => a.is_downloadable && a.access?.download).map(trackFromAudius) as Track[]);
      const got = await Promise.allSettled([popular, ...['hindi', 'punjabi', 'lofi'].map((q) => audiusSearch(q, 40))]);
      const lists = got.map((g) => (g.status === 'fulfilled' ? g.value : []));
      if (!lists.some((l) => l.length)) throw new Error('Audius did not answer');
      const out: Track[] = [], by = new Map<string, number>();
      for (let i = 0; i < 40; i++) for (const l of lists) {
        const t = l[i], n = t ? by.get(t.artist) ?? 0 : 0;
        if (t && n < 2 && !out.some((x) => x.id === t.id)) { out.push(t); by.set(t.artist, n + 1); }
      }
      return out;
    })();
    giveaways.catch(() => { giveaways = null; });
  }
  return giveaways;
}
let giveaways: Promise<Track[]> | null = null;

/** `keep`: an ordinary MP3, for playing in the app. `file`: what the artist put up, often a studio file many times that size. */
export type Download = { keep: string; file: string };
const downloads = new Map<string, Promise<Download | null>>();
let catalog: Promise<Set<string>> | undefined;
async function publishedSongs() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${API_BASE}/song-files/catalog.json`, { signal: controller.signal });
    if (!response.ok) throw Error('Catalog unavailable');
    return new Set<string>(await response.json());
  } finally {
    clearTimeout(timeout);
  }
}
/**
 * Check the operator's catalog before falling back to artist-enabled Audius downloads.
 */
export function downloadLink(t: Track): Promise<Download | null> {
  let hit = downloads.get(t.id);
  if (!hit) {
    hit = (async () => {
      const base = process.env.EXPO_PUBLIC_SONG_DOWNLOAD_URL?.replace(/\/+$/, '');
      const id = t.yt || t.id;
      if (!base && /^[\w-]{11}$/.test(id)) {
        try {
          catalog ??= publishedSongs();
          if ((await catalog).has(id)) {
            const url = `${API_BASE}/song-files/${id}.mp3`;
            return { keep: url, file: url };
          }
        } catch {
          catalog = undefined;
          downloads.delete(t.id);
        }
      }
      if (base && /^[\w-]{11}$/.test(id)) {
        const url = `${base}/${id}.mp3`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        try {
          const response = await fetch(url, { method: 'HEAD', signal: controller.signal });
          if (response.status === 200) return { keep: url, file: url };
          if (response.status !== 404) downloads.delete(t.id);
        } catch {
          downloads.delete(t.id);
        } finally {
          clearTimeout(timer);
        }
      }
      let a: any;
      if (t.id.startsWith('audius:')) {
        const r = await fetch(`${AUDIUS}/tracks/${t.id.slice(7)}?${AUDIUS_APP}`);
        if (!r.ok) throw new Error(`Audius error ${r.status}`);
        a = (await r.json()).data;
      } else {
        const by = artistCredits(t)[0]?.name || t.artist;
        a = (await audiusRaw(`${by} ${t.title}`, 10, '&has_downloads=true')).find((x) => x.is_downloadable && x.access?.download && sameName(x.user?.name || '', by) && sameTitle(x.title, t.title, by));
      }
      if (!a?.is_downloadable || !a.access?.download) return null;
      return { keep: `${AUDIUS}/tracks/${a.id}/stream?skip_play_count=true&${AUDIUS_APP}`, file: `${AUDIUS}/tracks/${a.id}/download?${AUDIUS_APP}` };
    })();
    downloads.set(t.id, hit);
    hit.catch(() => downloads.delete(t.id));
  }
  return hit;
}

/** Audius uploads are often titled "01 - Burn" or "Artist - Burn"; strip those before comparing. */
function sameTitle(audius: string, title: string, artist: string): boolean {
  const a = norm(audius), t = norm(title), ar = norm(artist);
  const stripped = a.replace(/^\d+\s+/, '').replace(ar + ' ', '');
  return a === t || stripped === t;
}

export let ytError = '';
/** yt: YouTube video id to play; ytAlt: next-best ids to try if the embed refuses (e.g. embedding disabled). */
export type Audio = { url: string; full: boolean; yt?: string; ytAlt?: string[]; /** why a full version wasn't used (shown to the listener) */ warn?: string };
const resolved = new Map<string, Audio | null>();

/* ---------- YouTube video lookup (through Verome API, no YouTube key) ---------- */
async function veromeVideos(q: string): Promise<YTVideo[]> {
  // when YouTube turns our server away, YouTube Music's list of videos is nearly as good. An empty answer is a failure too: there is
  // always something to be found for a song's name
  const d = await verome('/api/yt_search', { q, filter: 'videos' }).then((r) => { if (!r.results?.length) throw new Error('No answer'); return r; })
    .catch(() => verome('/api/search', { q, filter: 'videos', fallback: 0 }));
  const vids = ((d.results || []) as any[]).filter((v) => v.id || v.videoId).map((v): YTVideo => ({
    id: v.id || v.videoId, title: v.title || '', channel: v.channel?.name || (v.artists || []).map((a: any) => a.name).join(', '), secs: durSecs(v.duration),
    views: Number(String(v.viewCount?.text || '').replace(/\D/g, '')) || undefined, verified: v.verified, about: v.about,
  }));
  if (!vids.length) throw new Error('No answer');
  return vids;
}
/** YouTube Music "songs" results (the official audio uploads), tried again once if the first request fails. */
async function veromeSongHits(q: string): Promise<YTVideo[]> {
  const get = () => verome('/api/search', { q, filter: 'songs', fallback: 0 });
  const d = await get().catch(async () => { await sleep(500); return get(); });
  return ((d.results || []) as any[]).filter((v) => v.videoId).map((v) => ({
    id: v.videoId, title: v.title || '', channel: (v.artists || []).map((a: any) => a.name).join(' ') + ' - Topic', secs: durSecs(v.duration),
  }));
}
/** Rank search hits for a track: matching title, the artist's own or "- Topic" channel, similar length; avoid covers/remixes.
 * The official song, when it is plainly there, is enough; `all` also asks for every other upload. */
export async function youtubeFind(t: Track, all = false): Promise<string[]> {
  const want = norm(t.title), artist = norm(t.artist), first = artist.split(' ')[0] || artist;
  const trackNoise = isNoise(t.title);
  const secs = t.ms / 1000;
  const score = (v: YTVideo) => {
    const title = norm(v.title), ch = norm(v.channel.replace(/ - Topic$/, ''));
    let s = 0;
    if (title.includes(want)) s += 3;
    if (ch && (ch.includes(first) || artist.includes(ch))) s += 3;
    if (/ - Topic$/.test(v.channel)) s += 1; // auto-generated official audio
    if (!trackNoise && isNoise(v.title)) s -= 5;
    if (secs && v.secs) s += Math.abs(v.secs - secs) < 15 ? 2 : Math.abs(v.secs - secs) > 90 ? -3 : 0;
    if (v.secs > 900) s -= 4; // hour-long mixes / full albums
    return s;
  };
  // official song uploads first, then a plain video search; either list failing is fine as long as the other answers
  let asked: Promise<YTVideo[]> | undefined;
  const others = () => (asked ??= veromeVideos(`${t.artist} ${t.title}`).catch(() => [] as YTVideo[]));
  const cancel = after(all ? 0 : 700, () => { void others(); });
  const songs = await veromeSongHits(`${t.title} ${t.artist}`).catch(() => [] as YTVideo[]);
  cancel();
  if (!all) {
    const sure = songs.filter((v) => score(v) >= (secs ? 9 : 7));
    if (sure.length) return sure.slice(0, 5).map((v) => v.id);
  }
  // with something to play at hand, a slow answer is not waited for
  const videos = await (!all && songs.some((v) => score(v) > 3) ? Promise.race([others(), sleep(1500).then(() => [] as YTVideo[])]) : others());
  if (!songs.length && !videos.length) throw new Error('no YouTube results');
  const seen = new Set<string>();
  const vids = [...songs, ...videos].filter((v) => !seen.has(v.id) && !!seen.add(v.id));
  const ranked = vids.map((v, i) => ({ v, s: score(v) - i * 0.1 })).sort((a, b) => b.s - a.s); // ties keep YouTube's order
  let pick = ranked.filter((x) => x.s > 0);
  // Nothing matched well (e.g. a title in another script): a full song of about the right length beats a 30 s preview.
  if (!pick.length) pick = ranked.filter((x) => !isNoise(x.v.title) && x.v.secs <= 900 && (!secs || !x.v.secs || Math.abs(x.v.secs - secs) < 25));
  return pick.slice(0, 5).map((x) => x.v.id);
}

/* ---------- Music videos ----------
 * Many videos carry a song's name without playing that song: remixes, covers, another film's song of the same name, a sequel's title
 * track. So the name has to stand by itself in the video's title, and the singer, the film or the length has to agree with it.
 */
const musicVideos = new Map<string, Promise<YTVideo[]>>();
const FROM = /\((?:from|movie:?)\s*["“]?([^"”)]+)/i; // 'Kudmayi (From "Rocky Aur Rani")'
/** Music videos of the song, best first (none exists: empty). Playback itself uses the audio upload, which only shows the cover. */
export function findMusicVideos(t: Track): Promise<YTVideo[]> {
  let hit = musicVideos.get(t.id);
  if (!hit) {
    const film = FROM.exec(t.title)?.[1] || (/soundtrack/i.test(t.album || '') ? t.album!.replace(/\s*[([].*$/, '') : '');
    const name = t.title.replace(/\s*[([].*$/, '');
    hit = veromeVideos([t.artist.split(',')[0], name, norm(film) === norm(name) ? '' : film, 'official music video'].filter(Boolean).join(' ')).then((vids) => rankMusicVideos(vids, t));
    musicVideos.set(t.id, hit);
    hit.catch(() => musicVideos.delete(t.id)); // could not be looked up: ask again next time
  }
  return hit;
}
/** Another recording, or no song at all. Fine only when the song's own title says so too. */
const OTHER_CUT = /\b(covers?|karaoke|instrumental|remix|mix|mashup|lo ?fi|flip|slowed|reverb|sped up|8d|nightcore|unplugged|acoustic|live|livestream|tiny desk|concert|reprise|female|redux|recreated|dj|flute|piano|guitar|sings|performs|audio|choreography|status|ringtone|tutorial|reaction|review|jukebox|non ?stop|teaser|trailer|promo|preview|bts|behind the scenes|making of|interview|demo|shorts?|fan ?made|(?!(?:full|original|official|film|movie|video|complete|uncut|album|song|new)\b)[a-z]+ version)\b/g;
/** Words in a video's title that say nothing about which song it is. */
const FILLER = new Set('official music video videos mv full song songs lyrical lyric lyrics with new latest title track version film movie original exclusive remastered remaster out now hd hq uhd the and hindi punjabi bollywood'.split(' '));
/** Letters only, however the name is spelt: "Phir Bhi Tumko Chaahunga" = "Phir bhi tum ko chahunga". */
const letters = (x: string) => x.normalize('NFKC').replace(/(\d)[:.](\d)/g, '$1 $2').replace(/[\ud83c-\ud83e][\udc00-\udfff]|[\u2190-\u2bff\ufe0f\u200d]/g, ' ');
const plain = (x: string) => norm(letters(x).replace(/[()[\]{}]/g, ' '));
const loose = (x: string) => plain(x).replace(/ /g, '').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1');
/** The words of a title, cut where it is cut itself: "Film: Song | Singer (Full Video)". Parts between commas are names in a list. */
const titleParts = (x: string) => letters(x).replace(/\b\d{1,4} ?(k|p|fps)\b/gi, ' ')
  .split(/[|｜:•·~"“”«»()[\]{}#/\\!]+|\s['‘]|['’](?=\s)|\s[-–—]+\s?|[-–—]+\s|\b(?:feat|ft|featuring)\b\.?/i)
  .flatMap((p) => p.split(/[,&]/).map((bit, _, all) => ({ words: norm(bit).split(' ').filter(Boolean), list: all.length > 1 })));
/** Written in something else than Latin letters. */
const foreign = (x: string) => /[\u0370-\u1fff\u3040-\ud7ff]/.test(x);
const GUEST = /\b(?:with|feat|ft|featuring)\b\.? *([^()[\]|,&]+)/i;

export function rankMusicVideos(vids: YTVideo[], t: Track): YTVideo[] {
  const name = t.title.replace(/\s*[([].*$/, '').replace(/\btitle (track|song)\b/i, '') || t.title;
  const own = plain(t.title), ours = own + ' ' + plain(t.artist), nameWords = new Set(plain(name).split(' '));
  const people = (t.artists?.length ? t.artists.map((a) => a.name) : t.artist.split(/,|&/)).filter((a) => loose(a)).map((a) => {
    const [first, last] = plain(a).split(' ');
    return { all: loose(a), first, short: last ? `${first} ${last[0]} ` : a }; // labels write "Tanishk B"
  });
  const wanted = [...new Set([name, name.split(/\s+[-–—]\s+|\|/).find((x) => loose(x) && !people.some((p) => p.all === loose(x))) || ''].map(loose))].filter(Boolean);
  const longest = Math.max(...wanted.map((w) => w.length));
  // the film or album: 'Song (From "Film")', "Film (Original Motion Picture Soundtrack)", "Film - Song"
  const films = [FROM.exec(t.title)?.[1], ...(t.album || '').replace(/\(.*|\[.*/, '').split(/\s[-–]\s|:/)]
    .filter((x): x is string => !!x && loose(x).length > 3 && !wanted.includes(loose(x)));
  const known = new Set(plain([t.title, t.artist, ...films].join(' ')).split(' '));
  const length = t.ms / 1000, cuts = own.match(OTHER_CUT) || [], guest = loose(t.title.match(GUEST)?.[1] || '');

  /** How well the title names this song: 5 by itself, 3 after something unknown ("Ik Vaari Aa | Raabta": that is the film), 2 with a
   * few more words ("Sunn Raha Hai [Na Tu]") or fewer, 0 as part of something else. */
  const names = (v: YTVideo) => {
    const all = titleParts(v.title).flatMap((p, part) => p.words.filter((w) => nameWords.has(w) || (!FILLER.has(w) && !/^(19|20)\d\d$/.test(w))).map((w) => ({ w, part, list: p.list })));
    const begins = (x: string) => x.length > 9 && wanted.some((w) => w.startsWith(x) && !/\d/.test(w.slice(x.length)));
    let best = titleParts(v.title).some((p) => begins(loose(p.words.filter((w) => nameWords.has(w) || !FILLER.has(w)).join('')))) ? 2 : 0;
    for (let i = 0; i < all.length; i++) for (let j = i, got = ''; j < all.length && loose(got).length < longest; j++) {
      got += all[j].w;
      if (!wanted.includes(loose(got))) continue;
      const others = (x: { w: string; part: number }, at: number) => x.part === all[at].part && !known.has(x.w);
      const before = all.slice(0, i).filter((x) => others(x, i)), after = all.slice(j + 1).filter((x) => others(x, j));
      if (!before.length && !after.length) { if (!all.some((x) => x.part < all[i].part && !known.has(x.w))) return 5; best = 3; }
      // a number makes it another song ("… 3", "… 2.0"), and in a list it is somebody's name
      if (!all[i].list && all[i - 1]?.part !== all[i].part && after.length <= 2 && !after.some((x) => /^\d+$/.test(x.w))) best = Math.max(best, 2);
    }
    return best;
  };
  const score = (v: YTVideo) => {
    const title = plain(v.title), said = title.match(OTHER_CUT) || [];
    if (said.some((w) => !ours.includes(w)) || cuts.some((w) => !title.includes(w))) return 0;
    // the song's own upload shows a still cover; clips are far shorter than the song, compilations far longer
    if (/^Provided to YouTube/i.test(v.about || '') || / - Topic$/.test(v.channel) || (v.secs && v.secs > Math.max(600, length * 2.5))) return 0;
    const named = names(v), unlike = !named && foreign(v.title) !== foreign(t.title);
    if (!named && !unlike) return 0;
    const by = v.channel.split(/ and |, /).map((x) => loose(x).replace(/(vevo|oficial|official)$/, '')), text = loose(v.title) + ' ' + by.join(' '), about = loose(v.about || ''), words = new Set(title.split(' '));
    const singer = people.some((p) => (p.all.length > 4 ? text.includes(p.all) : words.has(p.first) || by.includes(p.all)) || title.includes(p.short)) ? 3
      : people.some((p) => p.all.length > 4 && about.includes(p.all)) ? 2.5 : people.some((p) => p.first.length > 3 && words.has(p.first)) ? 1.5 : 0;
    const film = films.some((x) => text.includes(loose(x))) ? 2 : films.some((x) => about.includes(loose(x))) ? 1 : 0;
    const off = length && v.secs ? Math.abs(v.secs - length) : 60;
    const theirs = (c: string) => people.some((p) => c === p.all || (v.verified && p.all.length > 4 && c.startsWith(p.all))), mine = by.some(theirs);
    const label = /t ?series|sony ?music|zee music|yrf|saregama|tips|speed records|coke studio|vevo/i.test(v.channel.replace(/-/g, ' '));
    // an upload shared by several channels comes without the tick
    const sure = v.verified !== false || (v.views || 0) > 5e6;
    const trust = mine ? (sure ? 4 : 1) : label && sure ? 3.5 : v.verified || (v.views || 0) > 1e8 ? 2 : v.verified === false && (v.views || 0) < 2e7 ? -4 : 0;
    if (v.secs && v.secs < (length ? length * (trust >= 2 ? 0.5 : 0.8) : 90)) return 0;
    // the name alone proves nothing, other songs share it
    if (unlike ? !singer || off > 3 || trust < 2 : named === 5 ? !singer && !film && !(off <= 3 && trust > 0) : singer + film + (off <= 25 ? 1 : 0) < 4) return 0;
    let n = named + singer + film + trust + Math.log10((v.views || 1000) + 1) * 0.8 + (off <= 3 ? 3 : off <= 10 ? 2 : off <= 25 ? 1 : v.secs > length * 1.6 ? -4 : off > 90 || v.secs < length * 0.75 ? -1.5 : 0);
    if (/\bvideo\b|full song/i.test(v.title)) n += 1;
    if (/\b(film|movie) version\b/i.test(v.title)) n -= 4;
    if (/\b(performance|animated)\b/i.test(v.title)) n -= 2;
    // a singer's channel that names itself in the title, but is not credited for the song: a cover, or a remix
    if (!label && by.some((c) => c.length > 4 && !theirs(c) && loose(v.title).includes(c))) n -= 4;
    // sung with somebody else, or without the guest this one has
    const other = plain(v.title.match(GUEST)?.[1] || '').split(' ').filter((w) => w && !FILLER.has(w));
    if (other.length && !other.some((w) => known.has(w))) n -= 4;
    if (guest && off > 25 && !(text + about).includes(guest)) return 0;
    // a lyric video is better than none, or than a cut that leaves out half the song; from the artist or the label only
    if (/\b(l[iy]r?ic(s|al)?|visuali[sz]er)\b/i.test(v.title)) return trust >= 3.5 || (v.views || 0) > 1e8 ? n - 5 : 0;
    return n;
  };
  return vids.map((v, i) => ({ v, n: score(v) - i * 0.05 })).filter((x) => x.n > 1).sort((x, y) => y.n - x.n).slice(0, 4).map((x) => x.v);
}

export type SongStats = { /** how often it was played on YouTube Music, e.g. "729M" ('' when unknown) */ plays: string; /** the same as a number, for sorting */ count: number; /** length in ms (0 when unknown) */ ms: number };
const statsCache = new Map<string, Promise<SongStats>>();
const statsOf = (plays = '', ms = 0): SongStats => ({ plays, count: (parseFloat(plays.replace(/,/g, '')) || 0) * ({ K: 1e3, M: 1e6, B: 1e9 }[plays.slice(-1)] ?? 1), ms });
/** Every list from YouTube Music says how often its songs were played: nobody needs to be asked again. */
function notePlays(x: any) { if (x.videoId && x.plays) statsCache.set(x.videoId, Promise.resolve(statsOf(x.plays, durSecs(x.duration) * 1000))); }
/** Those of songs that did not come with it (from a playlist, say) are kept on the device for a week: id, plays, length, day. */
const PLAYS = 'mujik.plays', today = () => Math.floor(Date.now() / 864e5);
const lookedUp = AsyncStorage.getItem(PLAYS).then((v) => new Map((JSON.parse(v || '[]') as [string, string, number, number][]).filter((x) => x[3] > today() - 7).map((x) => [x[0], x])))
  .catch(() => new Map<string, [string, string, number, number]>());
// a long list asks for every row at once: look them up a few at a time
let statsBusy = 0;
const statsQueue: (() => void)[] = [];
async function statsTurn<T>(job: () => Promise<T>): Promise<T> {
  if (statsBusy >= 4) await new Promise<void>((go) => statsQueue.push(go));
  else statsBusy++;
  try { return await job(); } finally { const next = statsQueue.shift(); if (next) next(); else statsBusy--; }
}
export function songStats(t: Track): Promise<SongStats> {
  let hit = statsCache.get(t.id);
  if (!hit) {
    hit = statsTurn(async () => {
      const kept = await lookedUp, old = kept.get(t.id);
      if (old) return statsOf(old[1], t.ms || old[2]);
      const plain = (s: string) => norm(s.replace(/\s*[([].*$/, '')) || s, want = plain(t.title), by = norm(firstArtist(t.artist));
      const rows = (await ytRows(`${firstArtist(t.artist)} ${t.title}`, 'songs')).filter((x) => x.videoId);
      const same = rows.find((x) => x.videoId === (t.yt ?? t.id)) ?? rows.find((x) => plain(x.title || '') === want && norm((x.artists || []).map((a: any) => a.name).join(' ')).includes(by));
      const ms = t.ms || durSecs(same?.duration) * 1000;
      if (same?.plays) { kept.set(t.id, [t.id, same.plays, ms, today()]); AsyncStorage.setItem(PLAYS, JSON.stringify([...kept.values()].slice(-600))).catch(() => {}); }
      return statsOf(same?.plays, ms);
    });
    statsCache.set(t.id, hit);
    hit.catch(() => statsCache.delete(t.id));
  }
  return hit;
}

/** Prefer a full-length match on Audius (same title + artist), else a 30s iTunes preview. */
export function findAudio(t: Track): Promise<Audio | null> {
  const now = audioNow(t);
  if (now) return Promise.resolve(now);
  let hit = looking.get(t.id);
  if (!hit) {
    looking.set(t.id, (hit = lookForAudio(t)));
    const over = () => { looking.delete(t.id); };
    hit.then(over, over);
  }
  return hit;
}
const looking = new Map<string, Promise<Audio | null>>();
/** Recordings found by searching: a song is only searched for once on a device. */
const FOUND = 'mujik.recordings';
const found = new Map<string, string[]>();
AsyncStorage.getItem(FOUND).then((v) => { for (const [id, ids] of JSON.parse(v || '[]')) if (!found.has(id)) found.set(id, ids); }).catch(() => {});
function keepFound(id: string, ids: string[]) {
  found.delete(id); found.set(id, ids); // the latest last
  AsyncStorage.setItem(FOUND, JSON.stringify([...found].slice(-500))).catch(() => {});
}
/** Another recording had to be used, since the first would not play. */
export const foundInstead = (t: Track, ids: string[]) => keepFound(t.id, ids);
/** What to play for the song, when that is known without asking anybody. */
export function audioNow(t: Track): Audio | null {
  const file = fileNow(t.id);
  if (file) return { url: file, full: true };
  if (file === null) return null; // kept on this device, but not opened yet
  if (t.url) return { url: t.url, full: true };
  const [id, ...alt] = found.get(t.id) ?? (t.yt ? [t.yt] : []);
  return id ? { url: '', full: true, yt: id, ytAlt: alt } : resolved.get(t.id) ?? null;
}
/** Fetches what a song needs before it is asked for: its recording, its words and its cover. */
export function getReady(t: Track): void {
  void findAudio(t).catch(() => {});
  void getLyrics(t).catch(() => {});
  if (t.art && !isTV) void Image.prefetch(t.art).catch(() => {}); // TVs show smaller ones
}
async function lookForAudio(t: Track): Promise<Audio | null> {
  const file = await fileOf(t.id);
  if (file) return { url: file, full: true };
  const now = audioNow(t);
  if (now) return now;
  let out: Audio | null = null, ytFailed = false, ytMissed = false;
  // YouTube first (the id Verome already gave us, else a Verome video search); Audius (full, indie) next; 30s preview last.
  try {
    const [id, ...alt] = await youtubeFind(t);
    if (id) { out = { url: '', full: true, yt: id, ytAlt: alt }; keepFound(t.id, [id, ...alt]); }
    else { ytMissed = true; console.warn(`[findAudio] no YouTube match for "${t.artist} - ${t.title}"`); }
  } catch (e) { ytError = (e as Error).message; ytFailed = true; console.warn('[findAudio] Verome lookup failed:', ytError, 'at', VEROME); }
  if (!out) {
    try {
      const hit = (await audiusRaw(`${t.artist} ${t.title}`, 10)).find(
        (a) => sameTitle(a.title, t.title, t.artist) &&
          (norm(a.user?.name || '').includes(norm(t.artist).split(' ')[0]) || norm(t.artist).includes(norm(a.user?.name || '').split(' ')[0])),
      );
      if (hit) out = { url: trackFromAudius(hit).url!, full: true };
    } catch {}
  }
  if (!out) {
    const preview = await findPreview(t);
    if (preview) out = { url: preview, full: false, warn: ytFailed ? `Couldn’t reach the music server (${VEROME}), so this is a 30-second preview.` : ytMissed ? 'No full version found, so this is a 30-second preview.' : undefined };
  }
  if (out?.full) resolved.set(t.id, out); // previews are never remembered: the next play looks for the full song again
  return out;
}

/** 30-second preview from the iTunes Search API (fallback). */
export async function findPreview(t: Track): Promise<string | null> {
  const qs = new URLSearchParams({ term: `${t.artist} ${t.title}`, entity: 'song', limit: '10' });
  let results: any[] = [];
  try {
    // iTunes throttles and its error responses lack CORS headers, so failures are treated as "no preview"
    const r = await fetch('https://itunes.apple.com/search?' + qs);
    results = (await r.json()).results || [];
  } catch {
    return null;
  }
  const best =
    results.find((x: any) => norm(x.trackName) === norm(t.title) && norm(t.artist).includes(norm(x.artistName).split(' ')[0])) ||
    results.find((x: any) => norm(x.trackName) === norm(t.title)) ||
    results[0];
  return best?.previewUrl || null;
}

/* ---------- Artist page ---------- */
const artistIdCache = new Map<string, string>();
const channelCache = new Map<string, string>();

/** The artist's YouTube Music channel, '' when there is none by that name. Throws when the search itself fails. */
async function findChannel(name: string): Promise<string> {
  const key = norm(name);
  if (!key) return '';
  const known = channelCache.get(key);
  if (known) return known;
  const list = await ytArtists(name);
  const latin = (x: string) => /[a-z]/.test(norm(x));
  const first = list[0];
  // Names differ a little between catalogues: "Diljit Dosanjh" is "Diljit" there, and other scripts are written in Latin letters.
  const near = first && (key.startsWith(norm(first.title) + ' ') && norm(first.title).length >= 4 && !/[,&]/.test(name) || !latin(name) && latin(first.title));
  const id = list.find((x) => sameName(x.title, name))?.id || (near ? first.id : '');
  if (id) channelCache.set(key, id);
  return id;
}

/** Resolve an artist's name to a page id: their YouTube Music channel, else a MusicBrainz id. */
export async function findArtistId(name: string, o: MbOpts = {}): Promise<string | null> {
  const key = norm(name);
  if (!key) return null;
  const channel = await findChannel(name).catch(() => '');
  if (channel) return channel;
  if (artistIdCache.has(key)) return artistIdCache.get(key)!;
  const arts: any[] = (await mb('artist', { query: name, limit: 5 }, o)).artists || [];
  const hit = arts.find((a) => norm(a.name) === key); // exact name only: a near match would open the wrong artist
  const id = hit?.id || null;
  if (id) artistIdCache.set(key, id);
  return id;
}

/** ListenBrainz popularity: an artist's most-listened recordings. */

export async function popularSongs(artistId: string): Promise<Track[]> {
  let rows: any[] = [];
  try { rows = await lb(`/popularity/top-recordings-for-artist/${artistId}`); } catch {}
  if (!Array.isArray(rows) || !rows.length) {
    // ListenBrainz has no (public) popularity data for this artist: fall back to their MusicBrainz recordings.
    const d = await mb('recording', { query: `arid:${artistId}`, limit: 50 });
    const seen = new Set<string>();
    return (d.recordings || [])
      .filter((r: any) => (r.releases || []).length && !isNoise(r.title, r.disambiguation || ''))
      .map(trackFromRecording)
      .filter((t: Track) => !seen.has(norm(t.title)) && !!seen.add(norm(t.title)))
      .slice(0, 10);
  }
  return rows.slice(0, 10).map((r): Track => ({
    id: r.recording_mbid, title: r.recording_name, artist: r.artist_name, artistId, album: r.release_name || '',
    releaseId: r.release_mbid || undefined,
    art: r.caa_release_mbid && r.caa_id ? `https://coverartarchive.org/release/${r.caa_release_mbid}/${r.caa_id}-250.jpg` : r.release_mbid ? artUrl('release', r.release_mbid) : '',
    ms: r.length || 0,
  }));
}

export type ArtistPage = { id: string; name: string; songs: Track[]; albums: Group[] };

function topSongs(d: any, id: string, name: string, rows: any[] = []): Track[] {
  return ((d.topSongs || []) as any[]).filter((x) => x.videoId).map((x): Track => (notePlays(x), {
    id: x.videoId, yt: x.videoId, title: x.title, artist: name, artistId: id, artists: [{ name, id }], album: '', art: hqArt(x.thumbnail),
    ms: durSecs(x.duration || rows.find((r) => r.videoId === x.videoId)?.duration) * 1000, // only the search knows how long they are
  }));
}
/** The artist's top songs on YouTube Music (it lists only a handful), then more of their songs from a song search. */
function youtubeTopSongs(name: string, channel: string, page: any, rows: any[]): Track[] {
  const more = rows.filter((x) => x.videoId && (x.artists || []).some((y: any) => y.id === channel || sameName(y.name || '', name))).map(veromeTrack);
  const seen = new Set<string>();
  return [...topSongs(page, channel, name, rows), ...more].filter((t) => { const k = norm(t.title.replace(/\s*[([].*$/, '')) || t.title; return !seen.has(k) && !!seen.add(k); });
}

const artistRows = new Map<string, Promise<any>>();
/** What YouTube Music has on an artist's page. Their photo, the words about them, their songs and albums all come from here: it is asked for once. */
function artistData(id: string): Promise<any> {
  let hit = artistRows.get(id);
  if (!hit) {
    artistRows.set(id, (hit = verome('/api/artists/' + encodeURIComponent(id))));
    hit.then((d) => { if (!d.artist?.name) artistRows.delete(id); }, () => artistRows.delete(id)); // nothing came: ask again next time
    if (artistRows.size > 60) artistRows.delete(artistRows.keys().next().value!);
  }
  return hit;
}
/** The albums and singles on that page. */
function recordsOf(d: any, name: string): Group[] {
  const of = (x: any, kind: string): Group => ({ id: x.browseId, kind: 'album', title: x.title, sub: `${d.artist?.name || name} • ${kind} ${x.year || ''}`.trim(), art: hqArt(x.thumbnail) });
  return [...((d.albums || []) as any[]).map((x) => of(x, 'Album')), ...((d.singles || []) as any[]).map((x) => of(x, 'Single'))].filter((g) => g.id);
}
/** The page of a YouTube Music channel; null when the channel is not an artist's or has nothing on it. */
async function channelPage(id: string, name: string): Promise<ArtistPage | null> {
  const more = name ? ytRows(name, 'songs').catch(() => []) : undefined; // both at once
  const d = await artistData(id), nm = d.artist?.name;
  if (!nm || !(d.topSongs?.length || d.albums?.length || d.singles?.length)) return null;
  return { id, name: nm, songs: youtubeTopSongs(nm, id, d, await (more ?? ytRows(nm, 'songs').catch(() => []))), albums: recordsOf(d, nm) };
}

export async function artistPage(id: string, name: string): Promise<ArtistPage> {
  const own = id.startsWith('UC') ? await channelPage(id, name).catch(() => null) : null;
  if (own) return own;
  // A MusicBrainz id, or a channel without a music page: look the artist up by name.
  const ch = await findChannel(name).catch(() => '');
  const page = ch && ch !== id ? await channelPage(ch, name).catch(() => null) : null;
  if (page) return page;
  // MusicBrainz is slow and patchy, so it only stands in when YouTube Music has no page for them.
  const mbid = id.startsWith('UC') ? '' : id;
  const [songs, albums] = mbid ? await Promise.all([popularSongs(mbid).catch(() => [] as Track[]), artistAlbums(mbid).catch(() => [] as Group[])]) : [[], []];
  if (!songs.length && !albums.length) throw new UserError(`Couldn’t load ${name}’s page right now. Please try again.`);
  return { id, name, songs, albums };
}

/* ---------- Artist photos (MusicBrainz -> Wikimedia Commons) ---------- */
const photoCache = new Map<string, Promise<string>>();
const commons = (file: string) => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=400`;

/** Photo URL for an artist ('' when none): MusicBrainz "image" relation, else the Wikidata P18 image. */
export function artistPhoto(id: string): Promise<string> {
  const hit = photoCache.get(id);
  if (hit) return hit;
  const p = (async () => {
    if (id.startsWith('UC')) return hqArt((await artistData(id)).artist?.thumbnail);
    const d = await mb(`artist/${id}`, { inc: 'url-rels' }, { prio: 1 });
    const rels: any[] = d.relations || [];
    const img = rels.find((r) => r.type === 'image')?.url?.resource as string | undefined;
    if (img) return commons(decodeURIComponent(img.split('/File:').pop() || '').replace(/_/g, ' '));
    const wd = rels.find((r) => r.type === 'wikidata')?.url?.resource as string | undefined;
    const q = wd?.split('/').pop();
    if (!q) return '';
    const r = await fetch(`https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${q}&props=claims&format=json&origin=*`);
    const file = (await r.json()).entities?.[q]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    return file ? commons(file) : '';
  })().catch(() => '');
  photoCache.set(id, p);
  return p;
}

/** Tracks of a specific release (used when a song only knows its release id, not a release group). */
export async function releaseTracks(releaseId: string): Promise<Track[]> {
  const rel = await mb(`release/${releaseId}`, { inc: 'recordings+artist-credits+release-groups' });
  return (rel.media || []).flatMap((m: any) => (m.tracks || []).map((t: any) => trackFromMedia(rel, t)));
}
