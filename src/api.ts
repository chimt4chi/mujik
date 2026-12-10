import { Platform } from 'react-native';
import { searchVideos, YTVideo } from './ytSearch';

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
};

const MB = 'https://musicbrainz.org/ws/2';
const LB = 'https://api.listenbrainz.org/1';
/** Your project URL or email, sent in the MusicBrainz User-Agent on native builds so they can contact you. */
const CONTACT = 'https://example.com/mujik';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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

/** MusicBrainz id for one credited artist. If the whole credit is itself one artist ("Simon & Garfunkel", "Tyler, The Creator"), that wins. */
export async function resolveArtistId(full: string, c: Credit, o: MbOpts = {}): Promise<string | null> {
  if (c.id) return c.id;
  if (full && norm(full) !== norm(c.name)) {
    const whole = await findArtistId(full, o).catch(() => null);
    if (whole) return whole;
  }
  return findArtistId(c.name, o);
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
      const timer = setTimeout(() => ctl.abort(), 4000);
      let r: Response;
      try { r = await fetch(url, { headers, signal: ctl.signal }); }
      catch (e) { if (i === 2) throw e; continue; }
      finally { clearTimeout(timer); }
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
const searchKey = (kind: string, q: string) => kind + ':' + q.trim().toLowerCase().replace(/\s+/g, ' ');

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
    const t = w.replace(/[^a-z0-9]/g, '');
    const fz = t.length >= 5 ? `${t}~2` : `${t}~1`;
    const v = i === ws.length - 1 ? `(${t}* OR ${fz})` : t.length >= 4 ? fz : t;
    return `(recording:${v} OR artist:${v})`;
  }).join(' AND ');
}

/** Songs: if the query contains a known artist's name ("radiohead creep"), search that artist's recordings for the rest. */
/** ListenBrainz Labs recording search: one call, ranks the real recording first, no 1 req/s limit (experimental endpoint). */
async function labsSongs(q: string): Promise<Track[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch(`https://labs.api.listenbrainz.org/recording-search/json?query=${encodeURIComponent(q)}`, { signal: ctl.signal });
    if (!r.ok) throw new Error(`ListenBrainz Labs ${r.status}`);
    const rows: any[] = await r.json();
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
      .map((x): Track => ({
        id: x.recording_mbid, title: x.recording_name, artist: x.artist_credit_name, album: x.release_name || '',
        releaseId: x.release_mbid || undefined,
        art: x.release_mbid ? artUrl('release', x.release_mbid) : '', ms: 0,
      }));
  } finally { clearTimeout(timer); }
}

/** Apple's catalogue ranks by popularity+relevance much like Spotify ("bang bang" -> Jessie J, K'naan, Nancy Sinatra...). Used as the main candidate source. */
async function itunes(term: string, entity: string, limit: number): Promise<any[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
  try {
    const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term, media: 'music', entity, limit: String(limit) }), { signal: ctl.signal });
    return (await r.json()).results || [];
  } catch { return []; } finally { clearTimeout(timer); }
}

const itunesTrack = (x: any): Track => ({
  id: 'it:' + x.trackId, title: x.trackName, artist: x.artistName, album: x.collectionName || '',
  art: (x.artworkUrl100 || '').replace('100x100', '300x300'), ms: x.trackTimeMillis || 0,
});

async function itunesSongs(q: string): Promise<Track[]> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 5000);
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
  } catch { return []; } finally { clearTimeout(timer); }
}

export async function searchSongs(q: string, o: MbOpts = {}): Promise<Track[]> {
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
  NOISE.test(((title || '').match(/\(.*?\)|\[.*?\]|\s[-–—]\s.*$/g) || []).join(' ') + ' ' + extra);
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

export type SearchAll = { top: { track?: Track; artist?: Group }; songs: Track[]; artists: Group[]; albums: Group[] };

/** Spotify-style "All" search: a Top result, then Songs, Artists and Albums sections. */
export function searchAll(q: string): Promise<SearchAll> {
  const gen = nextSearch();
  return cachedSearch(searchKey('all', q), gen, () => searchAllNow(q, { gen }));
}

async function searchAllNow(q: string, o: MbOpts): Promise<SearchAll> {
  const qn = norm(q);
  const [artistsRaw, songs, itArtists, albumList] = await Promise.all([
    mb('artist', { query: q, limit: 5 }, o).then((d) => d.artists || []).catch(() => []),
    searchSongs(q, o).catch(() => [] as Track[]),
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

function trackFromLB(m: any, extra: any = {}): Track {
  const mm = m.mbid_mapping || {}, ai = m.additional_info || {};
  // Docs: cover art is {caa_release_mbid}/{caa_id}-250.jpg; release_mbid is optional and may be "".
  const caaRelease = extra.caa_release_mbid || mm.caa_release_mbid;
  const caaId = extra.caa_id ?? mm.caa_id;
  const rel = extra.release_mbid || mm.release_mbid || ai.release_mbid;
  return {
    id: extra.recording_mbid || mm.recording_mbid || ai.recording_mbid || `${m.artist_name}|${m.track_name}`,
    title: m.track_name, artist: m.artist_name, album: m.release_name || '',
    artistId: extra.artist_mbids?.[0] || mm.artist_mbids?.[0] || ai.artist_mbids?.[0],
    releaseId: extra.release_mbid || mm.release_mbid || ai.release_mbid || undefined,
    rgId: mm.release_group_mbid || ai.release_group_mbid || undefined,
    art: caaRelease && caaId ? `https://coverartarchive.org/release/${caaRelease}/${caaId}-250.jpg`
       : caaRelease || rel ? artUrl('release', caaRelease || rel) : '',
    ms: 0,
  };
}

export async function trending(): Promise<Track[]> {
  const d = await lb('/stats/sitewide/recordings?range=week&count=50');
  return (d.payload?.recordings || []).map((r: any) => trackFromLB(r, r));
}

export async function userListens(user: string): Promise<Track[]> {
  const d = await lb(`/user/${encodeURIComponent(user)}/listens?count=50`);
  return (d.payload?.listens || []).map((l: any) => trackFromLB(l.track_metadata));
}

export type Playlist = { id: string; title: string; note: string };

/** The user's own playlists (private ones too when a token is given) plus ListenBrainz's "created for you" playlists. */
export async function userPlaylists(user: string, token?: string): Promise<Playlist[]> {
  const u = encodeURIComponent(user);
  const [own, made] = await Promise.all([
    lb(`/user/${u}/playlists?count=50`, { token }),
    lb(`/user/${u}/playlists/createdfor?count=25`).catch(() => ({ playlists: [] })),
  ]);
  const map = (list: any[], tag: string): Playlist[] => (list || []).map((p: any) => ({
    id: p.playlist.identifier.split('/').pop(), title: p.playlist.title,
    note: [tag, (p.playlist.annotation || '').replace(/<[^>]*>/g, '').trim()].filter(Boolean).join(' · '),
  }));
  const seen = new Set<string>();
  return [...map(made.playlists, 'Made for you'), ...map(own.playlists, '')].filter((p) => !seen.has(p.id) && !!seen.add(p.id));
}

export async function playlistTracks(id: string): Promise<Track[]> {
  const pl = (await lb('/playlist/' + id)).playlist;
  return (pl.track || []).map((t: any): Track => ({
    id: (t.identifier?.[0] || '').split('/').pop() || `${t.creator}|${t.title}`,
    title: t.title, artist: t.creator, album: t.album || '', art: '', ms: t.duration || 0,
  }));
}

export const validateToken = (token: string): Promise<{ valid: boolean; user_name?: string }> =>
  lb('/validate-token', { token });

/** `startedAt` is the Unix time playback began, which the API docs require for `listened_at`. */
export function scrobble(token: string | undefined, type: 'single' | 'playing_now', t: Track, startedAt?: number) {
  if (!token) return Promise.resolve();
  const item = {
    track_metadata: {
      artist_name: t.artist, track_name: t.title, ...(t.album ? { release_name: t.album } : {}),
      additional_info: {
        media_player: 'Mujik', submission_client: 'Mujik',
        ...(/^[0-9a-f-]{36}$/.test(t.id) ? { recording_mbid: t.id } : {}),
      },
    },
    ...(type === 'single' ? { listened_at: startedAt ?? Math.floor(Date.now() / 1000) } : {}),
  };
  return lb('/submit-listens', { token, body: { listen_type: type, payload: [item] } });
}

/* ---------- Audio sources ---------- */
const norm = (x: string) => x.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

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

async function audiusRaw(q: string, limit: number): Promise<any[]> {
  const r = await fetch(`${AUDIUS}/tracks/search?query=${encodeURIComponent(q)}&limit=${limit}&${AUDIUS_APP}`);
  if (!r.ok) throw new Error(`Audius error ${r.status}`);
  const d = await r.json();
  return (d.data || []).filter((a: any) => !a.is_delete && !a.is_unlisted && a.access?.stream !== false);
}

export async function audiusSearch(q: string): Promise<Track[]> {
  return (await audiusRaw(q, 25)).map(trackFromAudius);
}

export async function audiusTrending(limit = 20): Promise<Track[]> {
  const r = await fetch(`${AUDIUS}/tracks/trending?limit=${limit}&${AUDIUS_APP}`);
  if (!r.ok) throw new Error(`Audius error ${r.status}`);
  const d = await r.json();
  return (d.data || []).filter((a: any) => !a.is_delete && !a.is_unlisted && a.access?.stream !== false).map(trackFromAudius);
}

/** Audius uploads are often titled "01 - Burn" or "Artist - Burn"; strip those before comparing. */
function sameTitle(audius: string, title: string, artist: string): boolean {
  const a = norm(audius), t = norm(title), ar = norm(artist);
  const stripped = a.replace(/^\d+\s+/, '').replace(ar + ' ', '');
  return a === t || stripped === t;
}

export let ytError = '';
/** yt: YouTube video id to play; ytAlt: next-best ids to try if the embed refuses (e.g. embedding disabled). */
export type Audio = { url: string; full: boolean; yt?: string; ytAlt?: string[] };
const resolved = new Map<string, Audio | null>();

/* ---------- YouTube (needs the user's own free YouTube Data API v3 key) ---------- */
let ytKey = '';
export function setYouTubeKey(k: string) { ytKey = k.trim(); resolved.clear(); }
export const hasYouTubeKey = () => !!ytKey;

/** Find the best embeddable music video for a track. Costs 100 quota units (default quota: 10,000/day). */
export async function youtubeFind(t: Track): Promise<string | null> {
  const qs = new URLSearchParams({
    part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', maxResults: '5',
    q: `${t.artist} ${t.title}`, key: ytKey,
  });
  const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + qs);
  const d = await r.json();
  if (!r.ok) throw new Error(d?.error?.message || `YouTube error ${r.status}`);
  const items: any[] = d.items || [];
  const want = norm(t.title);
  const best = items.find((v) => norm(v.snippet?.title || '').includes(want)) || items[0];
  return best?.id?.videoId || null;
}

/* ---------- YouTube without a key (internal search endpoint; see ytSearch.ts) ---------- */
// Web can't call youtube.com (no CORS), so it goes through the /api/yt Vercel function.
// Set EXPO_PUBLIC_YT_PROXY to the deployed URL (https://<app>.vercel.app/api/yt) to use it from `expo start --web`.
const YT_PROXY = process.env.EXPO_PUBLIC_YT_PROXY || '/api/yt';

async function keylessVideos(q: string): Promise<YTVideo[]> {
  if (Platform.OS !== 'web') return searchVideos(q);
  const r = await fetch(`${YT_PROXY}?q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error(`YouTube proxy error ${r.status}`);
  return (await r.json()).videos || [];
}

/** Rank search hits for a track: matching title, the artist's own or "- Topic" channel, similar length; avoid covers/remixes. */
export async function youtubeFindKeyless(t: Track): Promise<string[]> {
  const vids = await keylessVideos(`${t.artist} ${t.title}`);
  const want = norm(t.title), artist = norm(t.artist), first = artist.split(' ')[0] || artist;
  const trackNoise = isNoise(t.title);
  const score = (v: YTVideo) => {
    const title = norm(v.title), ch = norm(v.channel.replace(/ - Topic$/, '')), secs = t.ms / 1000;
    let s = 0;
    if (title.includes(want)) s += 3;
    if (ch && (ch.includes(first) || artist.includes(ch))) s += 3;
    if (/ - Topic$/.test(v.channel)) s += 1; // auto-generated official audio
    if (!trackNoise && isNoise(v.title)) s -= 5;
    if (secs && v.secs) s += Math.abs(v.secs - secs) < 15 ? 2 : Math.abs(v.secs - secs) > 90 ? -3 : 0;
    if (v.secs > 900) s -= 4; // hour-long mixes / full albums
    return s;
  };
  return vids
    .map((v, i) => ({ id: v.id, s: score(v) - i * 0.1 })) // ties keep YouTube's order
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 5)
    .map((x) => x.id);
}

/** Prefer a full-length match on Audius (same title + artist), else a 30s iTunes preview. */
export async function findAudio(t: Track): Promise<Audio | null> {
  if (t.url) return { url: t.url, full: true };
  if (resolved.has(t.id)) return resolved.get(t.id)!;
  let out: Audio | null = null;
  // YouTube first (official API when a key is set, else keyless search); Audius (full, indie) next; 30s preview last.
  if (ytKey) {
    try {
      const id = await youtubeFind(t);
      if (id) out = { url: '', full: true, yt: id };
    } catch (e) { ytError = (e as Error).message; }
  }
  // No key (or the keyed search failed / ran out of quota): keyless search.
  if (!out) {
    try {
      const [id, ...alt] = await youtubeFindKeyless(t);
      if (id) out = { url: '', full: true, yt: id, ytAlt: alt };
    } catch (e) { ytError = (e as Error).message; }
  }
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
    if (preview) out = { url: preview, full: false };
  }
  resolved.set(t.id, out);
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
const artistIdCache = new Map<string, string | null>();

/** Resolve an artist name to a MusicBrainz id (used when a row only knows the artist's name). */
export async function findArtistId(name: string, o: MbOpts = {}): Promise<string | null> {
  const key = norm(name);
  if (artistIdCache.has(key)) return artistIdCache.get(key)!;
  const arts: any[] = (await mb('artist', { query: name, limit: 5 }, o)).artists || [];
  const hit = arts.find((a) => norm(a.name) === key); // exact name only: a near match would open the wrong artist
  const id = hit?.id || null;
  artistIdCache.set(key, id);
  return id;
}

/** ListenBrainz popularity: an artist's most-listened recordings. */
let lbToken = '';
export const setLBToken = (t: string) => { lbToken = t.trim(); };

export async function popularSongs(artistId: string): Promise<Track[]> {
  let rows: any[] = [];
  try { rows = await lb(`/popularity/top-recordings-for-artist/${artistId}`, { token: lbToken || undefined }); } catch {}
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

export async function artistPage(id: string, name: string): Promise<ArtistPage> {
  const [songs, albums] = await Promise.all([popularSongs(id).catch(() => [] as Track[]), artistAlbums(id).catch(() => [] as Group[])]);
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
