/**
 * What the app learns from your listening, and what it suggests because of it.
 *
 *  - Signals: songs played to the end, songs skipped, liked songs, "Not for me", and the artists picked at first launch.
 *  - Learning (learn.ts): from those it works out how much each artist, genre, script, kind of version, time of day… adds to or
 *    takes away from the chance that you will play a song to the end. Recent listening counts more. It is trained on this device
 *    from the listening history whenever something changed (a few milliseconds), so nothing has to be kept in step.
 *  - Songs to choose from come from YouTube Music's radios of songs you like; the model puts them in order for you, with a little
 *    curiosity: the less it knows about a song's artist, the more willing it is to give it a try.
 */
import { isTV } from './tv';
import { onUserChange } from './auth';
import { Features, Model, Example, Prior, bell, fit, seeded } from './learn';
import { Track, artistCredits, artistGenre, knownRadios, norm, scriptOf, songRadio, songsLike } from './api';
import { clearDoc, loadDoc, onMerged, saveDoc } from './persist';
import { loadPrefs } from './prefs';
import { Listen, clearHistory, getHistory, loadHistory, trackOf } from './stats';

type Song = Pick<Listen, 'id' | 'title' | 'artist' | 'artists' | 'len'>;
/** A song that was left early. `auto`: the app had picked it. `no`: the listener said it is not for them. */
type Skip = Song & { played: number; at: number; auto?: boolean; no?: boolean };
type Taste = { skips: Skip[]; genres: Record<string, string> };

const MAX_SKIPS = 400, MAX_GENRES = 500, MAX_LISTENS = isTV ? 250 : 700, MAX_LIKES = isTV ? 150 : 300; // learning from more keeps a TV busy for seconds
const EMPTY: Taste = { skips: [], genres: {} };
let taste = EMPTY; // skips: newest first
let liked: Track[] = [];
let picked: string[] = []; // artists chosen at first launch
let loading: Promise<void> | null = null;

export function loadTaste(): Promise<void> {
  loading ??= Promise.all([
    loadDoc<Taste>('taste').then((v) => { if (Array.isArray(v?.skips)) taste = { skips: v.skips, genres: { ...v.genres, ...taste.genres } }; }),
    loadPrefs().then((p) => { picked = p?.artists ?? []; }),
    loadHistory(),
  ]).then(() => {}, () => {});
  return loading;
}
onUserChange(() => { taste = EMPTY; liked = []; picked = []; loading = null; trained = null; });
onMerged('taste', (v) => { if (Array.isArray((v as Taste)?.skips)) taste = v as Taste; });
const save = () => saveDoc('taste', taste);

/** The liked songs, whenever they change. */
export const setLiked = (tracks: Track[]) => { liked = tracks; };

const songOf = (t: Track): Song => ({ id: t.id, title: t.title, artist: t.artist, artists: artistCredits(t).map((c) => c.name).filter(Boolean), len: t.ms || 0 });

/** A song was left before its middle. `len` and `played` in ms. */
export async function recordSkip(t: Track, played: number, len: number, no = false): Promise<void> {
  await loadTaste();
  const at = Math.floor(Date.now() / 1000), last = taste.skips[0];
  if (last && last.id === t.id && at - last.at < 600) { if (!no || last.no) return; taste = { ...taste, skips: taste.skips.slice(1) }; }
  const s: Skip = { ...songOf(t), len: Math.round(len || t.ms || 0), played: Math.round(played), at, ...(t.auto ? { auto: true } : {}), ...(no ? { no: true } : {}) };
  taste = { ...taste, skips: [s, ...taste.skips].slice(0, MAX_SKIPS) };
  save();
}
/** "Not for me": the strongest hint there is. */
export const notForMe = (t: Track) => recordSkip(t, 0, 0, true);

/** Forgets the listening history and everything that was learned from it. */
export function forget(): void {
  clearHistory();
  taste = { ...taste, skips: [] };
  clearDoc('taste', taste);
}

/* ---------- Describing a song ---------- */
const names = (s: Song) => [...new Set((s.artists?.length ? s.artists : s.artist.split(/,| & /)).map((a) => norm(a)).filter(Boolean))];
const keyOf = (s: Song) => `${norm(s.title) || s.title}|${names(s)[0] ?? ''}`;
const KINDS: [string, RegExp][] = [
  ['remix', /\bre-?mix|\bmix\b|\bdj\b/i], ['slowed', /lo-?fi|slowed|reverb/i], ['acoustic', /unplugged|acoustic/i],
  ['live', /\blive\b|\bconcert\b/i], ['cover', /\bcover\b|\breprise\b/i], ['instrumental', /instrumental|karaoke/i],
];
const partOfDay = (at: number) => { const h = new Date(at * 1000).getHours(); return h < 5 || h >= 22 ? 'night' : h < 11 ? 'morning' : h < 17 ? 'day' : 'evening'; };
const genreOf = (who: string[]) => { for (const n of who) if (taste.genres[n]) return taste.genres[n]; return ''; };

/** What is known at the moment a song is offered: the song before it, the time, and what was heard until then. */
type Moment = { before?: Song; at?: number; songs: Set<string>; artists: Set<string> };

function features(s: Song, m: Moment): [string, number][] {
  const who = names(s), key = keyOf(s), genre = genreOf(who), script = scriptOf(s.title + s.artist);
  const f: [string, number][] = [['any', 1], ['song:' + key, 1], ['script:' + script, 1]];
  for (const n of who) f.push(['artist:' + n, 1 / Math.sqrt(who.length)]);
  if (genre) { f.push(['genre:' + genre, 1]); if (m.at) f.push([`time:${partOfDay(m.at)}/${genre}`, 1]); }
  for (const [k, re] of KINDS) if (re.test(s.title)) f.push(['kind:' + k, 1]);
  if (s.len > 400_000) f.push(['long', 1]);
  f.push([m.songs.has(key) ? 'heard' : who.some((n) => m.artists.has(n)) ? 'artist heard' : 'new', 1]);
  if (m.before) {
    const w = names(m.before), g = genreOf(w);
    if (w.some((n) => who.includes(n))) f.push(['after: same artist', 1]);
    if (g && genre) f.push([g === genre ? 'after: same genre' : 'after: other genre', 1]);
    if (scriptOf(m.before.title + m.before.artist) !== script) f.push(['after: other script', 1]);
  }
  return f;
}

/** What is assumed before anything is known about the listener, and how far a listener may be from it. */
const PRIORS: Record<string, readonly [number, number]> = {
  artist: [0, 1], song: [0, 0.7], genre: [0, 0.8], time: [0, 0.4], script: [0, 0.5], kind: [-0.2, 0.6], long: [-0.2, 0.4],
  any: [0, 0.5], heard: [0, 0.4], 'artist heard': [0, 0.3], new: [0, 0.4],
  'after: same artist': [0.3, 0.4], 'after: same genre': [0.4, 0.4], 'after: other genre': [-0.3, 0.4], 'after: other script': [-1.2, 0.5],
  place: [-1, 0], also: [1, 0], // where the radio puts it (per ten places), and how many of your other songs lead to it too
};
const prior: Prior = (name) => PRIORS[name] ?? PRIORS[name.slice(0, name.indexOf(':'))] ?? [0, 0.5];

/* ---------- Learning ---------- */
const SITTING = 1800; // seconds between two songs that belong together

function examples(now: number): { list: Example[]; heard: Moment } {
  const m: Moment = { songs: new Set(), artists: new Set() };
  const list: Example[] = [];
  const events = [
    ...getHistory().slice(0, MAX_LISTENS).map((l) => ({ s: l as Song, at: l.at, done: Math.min(1, l.played / (l.len || 210_000)), skip: undefined as Skip | undefined })),
    ...taste.skips.map((k) => ({ s: k as Song, at: k.at, done: Math.min(1, k.played / (k.len || 210_000)), skip: k as Skip | undefined })),
  ].sort((a, b) => a.at - b.at);
  let last: (typeof events)[number] | undefined;
  for (const e of events) {
    const fades = 0.25 + 0.75 * Math.exp(-(now - e.at) / 86400 / 45); // what you played this month says more than last spring
    const before = last && e.at - last.at < SITTING ? last.s : undefined;
    const f = features(e.s, { ...m, before, at: e.at });
    if (e.skip) list.push(e.skip.no ? { f, y: 0, w: 4 } : { f, y: e.done * 0.4, w: fades * (e.skip.auto ? 1 : 0.6) });
    else list.push({ f, y: e.done >= 0.85 ? 1 : 0.6 + 0.4 * e.done, w: fades });
    m.songs.add(keyOf(e.s)); names(e.s).forEach((n) => m.artists.add(n));
    if (!e.skip) last = e; // a skipped song does not set the mood
  }
  const plain = (s: Song) => features(s, m).filter(([n]) => n !== 'heard' && n !== 'artist heard' && n !== 'new');
  for (const t of liked.slice(-MAX_LIKES)) {
    const s = songOf(t);
    list.push({ f: plain(s), y: 1, w: 2 });
    m.songs.add(keyOf(s)); names(s).forEach((n) => m.artists.add(n));
  }
  for (const a of picked) { list.push({ f: [['artist:' + norm(a), 1]], y: 1, w: 2 }); m.artists.add(norm(a)); }
  return { list, heard: m };
}

type Trained = { model: Model; heard: Moment; from: unknown[] };
let trained: Trained | null = null;
/** The model for everything known right now; trained again only when something changed. */
function learned(): Trained {
  const from = [getHistory(), taste.skips, taste.genres, liked, picked];
  if (trained && from.every((x, i) => x === trained!.from[i])) return trained;
  const { list, heard } = examples(Date.now() / 1000);
  trained = { model: fit(list, prior), heard, from };
  return trained;
}

/** Looks up the genres of artists that are not known yet: a few at a time, and never for long. */
async function learnGenres(who: string[], max = 8): Promise<void> {
  const plays = new Map<string, number>();
  for (const l of getHistory().slice(0, 200)) for (const n of names(l)) plays.set(n, (plays.get(n) ?? 0) + 1);
  const often = [...plays].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([n]) => n);
  const unknown = (list: string[]) => [...new Set(list)].filter((n) => n && !taste.genres[n]);
  const ask = [...new Set([...unknown(who).slice(0, max), ...unknown(often).slice(0, 4)])];
  if (!ask.length) return;
  const all = Promise.all(ask.map(async (n): Promise<[string, string]> => [n, await artistGenre(n)])).then((found) => {
    const got = found.filter(([, g]) => g);
    if (!got.length) return;
    taste = { ...taste, genres: Object.fromEntries([...Object.entries(taste.genres), ...got].slice(-MAX_GENRES)) };
    save();
  });
  await Promise.race([all, new Promise((done) => setTimeout(done, 2500))]);
}

/* ---------- Choosing ---------- */
type Candidate = { t: Track; extra: Features; minus?: number };
/** How strongly being unsure about a song moves it up or down the list. */
const CURIOUS = 0.35;

/** Puts songs in order for this listener: the likeliest to be enjoyed first, without one artist filling the list. */
function choose(pool: Candidate[], want: number, m: Omit<Moment, 'songs' | 'artists'> = {}, random = Math.random, perArtist = 3): Track[] {
  const { model, heard } = learned();
  const rest = pool.map(({ t, extra, minus = 0 }) => {
    const s = songOf(t), { mean, spread } = model.score([...features(s, { ...heard, ...m }), ...extra]);
    return { t, who: names(s)[0] ?? '', value: mean + CURIOUS * spread * bell(random) - minus };
  });
  const out: Track[] = [], by = new Map<string, number>(), order: string[] = [];
  while (rest.length && out.length < want) {
    let best = -1, top = -Infinity;
    rest.forEach((r, i) => {
      const v = r.value - 0.5 * (by.get(r.who) ?? 0) - (order.at(-1) === r.who && order.at(-2) === r.who ? 4 : 0) - ((by.get(r.who) ?? 0) >= perArtist ? 4 : 0);
      if (v > top) { top = v; best = i; }
    });
    const [r] = rest.splice(best, 1);
    out.push(r.t); order.push(r.who); by.set(r.who, (by.get(r.who) ?? 0) + 1);
  }
  return out;
}
const place = (at: number): readonly [string, number] => ['place', at / 10];

/** Songs to queue after `seed`, best first. `exclude`: ids already in the queue or just played. */
export async function suggestSongs(seed: Track, exclude: Set<string>, want = 12): Promise<Track[]> {
  await loadTaste();
  const now = Date.now() / 1000, recent = new Set(getHistory().filter((l) => now - l.at < 86400).map((l) => l.id));
  const favourites = learned().model.top('artist:').filter(([, w]) => w > 0.2).slice(0, 2).map(([n]) => n);
  const like = (await songsLike(seed, favourites)).filter(({ t }) => t.id !== seed.id && !exclude.has(t.id));
  if (!like.length) return [];
  await learnGenres([...names(songOf(seed)), ...like.slice(0, 20).map(({ t }) => names(songOf(t))[0])]);
  // songs that the ones before this one lead to as well fit the mood best
  const others = await knownRadios(getHistory().slice(0, 4).filter((l) => l.id !== seed.id && now - l.at < 2 * SITTING).map((l) => l.id));
  const also = (t: Track) => others.reduce((n, r) => { const at = r.findIndex((x) => x.id === t.id); return at < 0 ? n : n + 0.5 / (1 + at / 12); }, 0);
  return choose(like.map(({ t, at }) => ({ t: { ...t, auto: true }, extra: [place(at), ['also', also(t)]], minus: recent.has(t.id) ? 6 : 0 })), want, { before: songOf(seed), at: now });
}

/** The same songs, the ones for this listener first. */
export async function forListener(songs: Track[], seed: Track, want: number): Promise<Track[]> {
  await loadTaste();
  return choose(songs.map((t, at) => ({ t, extra: [place(at)] })), want, { before: songOf(seed) });
}

/** Today's picks: songs that several of your favourites lead to. Empty until there is something to go by. */
export async function madeForYou(day: string): Promise<{ title: string; tracks: Track[] }[]> {
  await loadTaste();
  const { model, heard } = learned(), random = seeded(day), now = Date.now() / 1000;
  const loved = new Map<string, { t: Track; value: number }>();
  const consider = (t: Track, bonus: number) => {
    const s = songOf(t), { mean, spread } = model.score(features(s, heard));
    if (!loved.has(keyOf(s))) loved.set(keyOf(s), { t, value: mean + 0.8 * spread * bell(random) + bonus });
  };
  for (const l of getHistory().slice(0, 300)) consider(trackOf(l), now - l.at < 7 * 86400 ? 0.6 : 0);
  for (const t of liked.slice(-100)) consider(t, 0.3);
  if (loved.size < 5) return [];
  const seeds: Track[] = [], used = new Set<string>();
  for (const { t } of [...loved.values()].sort((a, b) => b.value - a.value)) {
    const a = names(songOf(t))[0] ?? '';
    if (used.has(a)) continue;
    used.add(a); seeds.push(t);
    if (seeds.length === 5) break;
  }
  const radios = await Promise.all(seeds.map((t) => songRadio(t).catch(() => [] as Track[])));
  const pool = new Map<string, { t: Track; at: number; also: number }>();
  const lately = new Set(getHistory().filter((l) => now - l.at < 7 * 86400).map((l) => keyOf(l)));
  for (const r of radios) r.forEach((t, at) => {
    const k = keyOf(songOf(t)), old = pool.get(k);
    if (lately.has(k)) return;
    if (old) { old.also += 1 / (1 + at / 12); old.at = Math.min(old.at, at); } else pool.set(k, { t, at, also: 0 });
  });
  if (pool.size < 8) return [];
  await learnGenres([...pool.values()].sort((a, b) => a.at - b.at).slice(0, 30).map(({ t }) => names(songOf(t))[0]), 10);
  const all = [...pool.values()].map(({ t, at, also }): Candidate => ({ t, extra: [place(at), ['also', also]] }));
  const mix = choose(all, 20, {}, random);
  const fresh = all.filter(({ t }) => !mix.includes(t) && !names(songOf(t)).some((n) => heard.artists.has(n)));
  return [{ title: 'Made for you', tracks: mix }, { title: 'New artists to try', tracks: fresh.length >= 5 ? choose(fresh, 15, {}, random, 2) : [] }].filter((x) => x.tracks.length);
}

/** What was learned, in words: the artists and genres that speak for a song, and those that speak against it. */
export async function whatILearned(): Promise<{ likes: string[]; less: string[]; finished: number; skipped: number; liked: number }> {
  await loadTaste();
  const { model } = learned(), called = new Map<string, string>();
  for (const s of [...getHistory(), ...taste.skips, ...liked.map(songOf)]) for (const n of s.artists?.length ? s.artists : [s.artist]) if (!called.has(norm(n))) called.set(norm(n), n);
  for (const a of picked) if (!called.has(norm(a))) called.set(norm(a), a);
  const title = (g: string) => g.replace(/(^|[\s/&-])\p{L}/gu, (c) => c.toUpperCase());
  const all = [...model.top('artist:').map(([n, w]): [string, number] => [called.get(n) ?? title(n), w]), ...model.top('genre:').map(([n, w]): [string, number] => [title(n), w * 1.2])];
  return {
    likes: all.filter(([, w]) => w > 0.25).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n]) => n),
    less: all.filter(([, w]) => w < -0.25).sort((a, b) => a[1] - b[1]).slice(0, 6).map(([n]) => n),
    finished: getHistory().length, skipped: taste.skips.length, liked: liked.length,
  };
}
