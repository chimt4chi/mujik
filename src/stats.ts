/**
 * Listening history and the numbers derived from it.
 *
 * The history belongs to the signed-in listener: it is kept in the database (with a copy on the device, see persist.ts) and is what
 * the "Your stats" screen and the queue suggestions are built from. A listen is
 * recorded once the listener has stayed with a track past the halfway point,
 * the same moment the play is saved to their listening history.
 */
import { useEffect, useState } from 'react';
import { onUserChange } from './auth';
import { clearDoc, loadDoc, onMerged, saveDoc } from './persist';
import { Track, artistCredits } from './api';

export type Listen = {
  id: string;
  title: string;
  artist: string;
  /** each credited artist, so a collaboration counts for everyone on it */
  artists: string[];
  album: string;
  art: string;
  /** the track's own length in ms, when known */
  len: number;
  /** how much of it was actually played, in ms */
  played: number;
  /** Unix seconds when the track started */
  at: number;
};

/** Plenty for stats, small enough to keep in memory and in one storage value. */
const MAX = 1000;
/** Seconds: a second record of the same track this soon is the same listen. */
const SAME = 30;

let history: Listen[] = []; // newest first
let loaded = false;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();

const emit = () => subs.forEach((f) => f());
const save = () => saveDoc('history', history);
/** Newest first. Entries without a time were never played: apps before 1.1.65 wrote one when they were opened in the middle of a song. */
const read = (v: Listen[]) => v.filter((l) => l.at > 0).sort((a, b) => b.at - a.at);
onMerged('history', (v) => { if (Array.isArray(v)) { history = read(v); emit(); } });

export function loadHistory(): Promise<void> {
  if (loaded) return Promise.resolve();
  loading ??= loadDoc<Listen[]>('history')
    .then((v) => { if (Array.isArray(v)) history = read(v); })
    .catch(() => {})
    .then(() => { loaded = true; emit(); });
  return loading;
}

// A different listener signed in: forget the previous one's history.
onUserChange(() => { history = []; loaded = false; loading = null; emit(); });

/** Newest first. */
export const getHistory = (): Listen[] => history;

/** The history, re-rendering the caller whenever it changes. */
export function useHistory(): { history: Listen[]; ready: boolean } {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    subs.add(f);
    loadHistory();
    return () => { subs.delete(f); };
  }, []);
  return { history, ready: loaded };
}

/** Records a track the listener stayed with. `played` is how far they got, in ms. */
export async function recordListen(t: Track, at: number, played: number): Promise<void> {
  await loadHistory();
  const top = history[0];
  if (top && top.id === t.id && Math.abs(top.at - at) < SAME) return;
  const l: Listen = {
    id: t.id,
    title: t.title,
    artist: t.artist,
    artists: artistCredits(t).map((c) => c.name).filter(Boolean),
    album: t.album || '',
    art: t.art || '',
    len: Math.max(0, Math.round(t.ms || 0)),
    played: Math.max(0, Math.round(played)),
    at,
  };
  history = [l, ...history].slice(0, MAX);
  save();
  emit();
}

/** Grows the newest listen as its track keeps playing. */
export function extendListen(id: string, played: number): void {
  const top = history[0];
  const ms = Math.round(played);
  if (!top || top.id !== id || !(ms > top.played)) return;
  history = [{ ...top, played: ms }, ...history.slice(1)];
  save();
  emit();
}

export function clearHistory(): void {
  history = [];
  loaded = true;
  clearDoc('history', history);
  emit();
}

/** A listen turned back into something playable (audio is looked up again by name). */
export const trackOf = (l: Listen): Track => ({
  id: l.id,
  // songs from YouTube Music go by the name of their recording: without it, every play would search for it again
  ...(/^[\w-]{11}$/.test(l.id) ? { yt: l.id } : {}),
  title: l.title,
  artist: l.artist,
  artists: l.artists.length ? l.artists.map((name) => ({ name, join: ', ' })) : undefined,
  album: l.album,
  art: l.art,
  ms: l.len,
});

/* ---------- Aggregation ---------- */

export type Range = '7d' | '30d' | 'all';
export const RANGES: readonly (readonly [Range, string])[] = [['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['all', 'All time']];

/** A ranked row: a track or an artist. */
export type Count = { key: string; title: string; sub: string; art: string; plays: number; ms: number; listen: Listen };
export type Bucket = { label: string; plays: number; ms: number };
export type Stats = {
  plays: number;
  ms: number;
  tracks: number;
  artists: number;
  topTracks: Count[];
  topArtists: Count[];
  /** days (7d/30d) or months (all time), oldest first */
  buckets: Bucket[];
  byHour: number[];
  peakHour: number | null;
  /** consecutive days up to today with at least one play */
  streak: number;
  first: number | null;
};

const DAY = 86400e3;
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayBefore = (t: number) => { const d = new Date(t); d.setDate(d.getDate() - 1); return startOfDay(d.getTime()); };

export function summarize(all: Listen[], range: Range, now = Date.now()): Stats {
  const cutoff = range === 'all' ? 0 : now - (range === '7d' ? 7 : 30) * DAY;
  const list = all.filter((l) => l.at * 1000 >= cutoff);

  const tracks = new Map<string, Count>();
  const artists = new Map<string, Count>();
  const byHour = Array<number>(24).fill(0);
  const hourMs = Array<number>(24).fill(0);
  let ms = 0;

  const add = (m: Map<string, Count>, key: string, title: string, sub: string, l: Listen) => {
    const c = m.get(key) || { key, title, sub, art: l.art, plays: 0, ms: 0, listen: l };
    c.plays++;
    c.ms += l.played;
    if (!c.art && l.art) c.art = l.art;
    m.set(key, c);
  };

  for (const l of list) {
    ms += l.played;
    add(tracks, `${l.title}\u0000${l.artist}`.toLowerCase(), l.title, l.artist, l);
    for (const name of (l.artists.length ? l.artists : [l.artist]).filter(Boolean)) {
      add(artists, name.toLowerCase(), name, '', l);
    }
    const h = new Date(l.at * 1000).getHours();
    byHour[h]++;
    hourMs[h] += l.played;
  }
  const rank = (m: Map<string, Count>) => [...m.values()].sort((a, b) => b.plays - a.plays || b.ms - a.ms);

  // Day buckets for a window, month buckets for all time.
  const n = range === 'all' ? 12 : range === '7d' ? 7 : 30;
  const today = startOfDay(now);
  const nd = new Date(now);
  const nowMonths = nd.getFullYear() * 12 + nd.getMonth();
  const buckets: Bucket[] = Array.from({ length: n }, (_, i) => {
    const back = n - 1 - i;
    if (range === 'all') return { label: MO[new Date(nd.getFullYear(), nd.getMonth() - back, 1).getMonth()], plays: 0, ms: 0 };
    const d = new Date(today - back * DAY);
    return { label: range === '7d' ? WD[d.getDay()] : back % 5 === 0 ? String(d.getDate()) : '', plays: 0, ms: 0 };
  });
  for (const l of list) {
    const at = l.at * 1000;
    const d = new Date(at);
    const back = range === 'all' ? nowMonths - (d.getFullYear() * 12 + d.getMonth()) : Math.round((today - startOfDay(at)) / DAY);
    const b = buckets[n - 1 - back];
    if (back >= 0 && back < n && b) { b.plays++; b.ms += l.played; }
  }

  const days = new Set(all.map((l) => startOfDay(l.at * 1000)));
  let streak = 0;
  let cur = days.has(today) ? today : dayBefore(today); // nothing played yet today isn't a broken streak
  while (days.has(cur)) { streak++; cur = dayBefore(cur); }

  let peak = 0;
  for (let h = 1; h < 24; h++) if (byHour[h] > byHour[peak] || (byHour[h] === byHour[peak] && hourMs[h] > hourMs[peak])) peak = h;
  return {
    plays: list.length,
    ms,
    tracks: tracks.size,
    artists: artists.size,
    topTracks: rank(tracks),
    topArtists: rank(artists),
    buckets,
    byHour,
    peakHour: list.length ? peak : null,
    streak,
    first: all.length ? all[all.length - 1].at : null,
  };
}

/** "3 hr 12 min", "47 min", "40 sec" */
export function humanMs(ms: number): string {
  if (ms < 60000) return `${Math.max(0, Math.floor(ms / 1000))} sec`;
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}

/** "9 PM", "midnight" */
export function humanHour(h: number): string {
  if (h === 0) return 'midnight';
  if (h === 12) return 'noon';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}
