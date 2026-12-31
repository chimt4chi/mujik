/** What the Home page is made of, shared by the phone, desktop and TV versions. */
import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Track, songRadio, tasteSongs } from './api';
import { getAuth } from './auth';
import { Prefs, shelvesFor } from './prefs';
import { trackOf, useHistory } from './stats';
import { quiet } from './quiet';
import { forListener, madeForYou } from './taste';

export type Shelves = { title: string; tracks: Track[] }[];
const HOME_KEY = 'mujik.home';
/** At the top of Home, on every device. */
export const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const homeCache = new Map<string, Shelves>(); // survives tab switches and remounts

/** The songs played most in the last month, for the top of the page. Counted once per visit, so they stay in place while you listen. */
export function useOften(): Track[] {
  const { history, ready } = useHistory();
  const [songs, setSongs] = useState<Track[] | null>(null);
  if (!songs && ready && history.length) {
    const since = history[0].at - 30 * 86400, plays = new Map<string, number>(), first = new Map<string, Track>();
    for (const l of history) {
      if (l.at < since) break;
      plays.set(l.id, (plays.get(l.id) || 0) + 1);
      if (!first.has(l.id)) first.set(l.id, trackOf(l));
    }
    setSongs([...first.values()].sort((a, b) => plays.get(b.id)! - plays.get(a.id)!).slice(0, 4)); // equally often: the latest first
  }
  return songs ?? NONE;
}
const NONE: Track[] = [];

const forYou: { key: string; shelves: Shelves } = { key: '', shelves: [] };
/** Today's picks for this listener (see taste.ts). They stay the same all day, and are there at once from the second visit on. */
export function useForYou(): Shelves {
  const [shelves, setShelves] = useState<Shelves>(forYou.shelves);
  useEffect(() => {
    let live = true;
    const store = `mujik.foryou.${getAuth()?.user.id ?? 'anon'}`, key = `${store}.${new Date().toDateString()}`;
    if (forYou.key === key) return;
    const show = (s: Shelves) => { Object.assign(forYou, { key, shelves: s }); if (live) setShelves(s); };
    void (async () => {
      const kept = await AsyncStorage.getItem(store).then((v) => (v ? JSON.parse(v) : null)).catch(() => null);
      if (kept?.key === key) return show(kept.shelves);
      await quiet(3500);
      const s = await madeForYou(key).catch(() => [] as Shelves);
      if (!s.length) return;
      show(s);
      AsyncStorage.setItem(store, JSON.stringify({ key, shelves: s })).catch(() => {});
    })();
    return () => { live = false; };
  }, []);
  return shelves;
}

/** "Because you played…": songs that go with your latest song and with the one you play most, one shelf each. */
export function useBecause(): Shelves {
  const { history, ready } = useHistory();
  const [shelves, setShelves] = useState<Shelves>([]);
  const started = useRef(false);
  useEffect(() => {
    if (!ready || !history.length || started.current) return;
    started.current = true; // once per visit, so the page does not rearrange itself while you listen
    const recent = history.slice(0, 100), plays = new Map<string, number>();
    for (const l of recent) plays.set(l.id, (plays.get(l.id) || 0) + 1);
    const last = recent[0];
    const most = recent.filter((l) => l.id !== last.id && l.artist !== last.artist).sort((a, b) => plays.get(b.id)! - plays.get(a.id)!)[0];
    const heard = new Set(recent.slice(0, 20).map((l) => l.id));
    void Promise.all([last, most].filter(Boolean).map(async (l) => {
      const seed: Track = { id: l.id, title: l.title, artist: l.artist, album: l.album, art: '', ms: 0 };
      const like = (await songRadio(seed).catch(() => [] as Track[])).filter((t) => !heard.has(t.id));
      await quiet(3500);
      return { title: `Because you played ${l.title}`, tracks: await forListener(like, seed, 15) };
    })).then((r) => setShelves(r.filter((x) => x.tracks.length > 3)));
  }, [ready, history]);
  return shelves;
}

/** The shelves for these tastes. null = not known yet; nothing generic is shown meanwhile, so the page never rearranges itself. */
export function useTasteShelves(prefs: Prefs): Shelves | null {
  const prefKey = JSON.stringify(prefs);
  const personal = shelvesFor(prefs).length > 0;
  const [mine, setMine] = useState<Shelves | null>(() => (personal ? homeCache.get(prefKey) ?? null : []));
  useEffect(() => {
    let live = true;
    if (!personal) { setMine([]); return; }
    // Last visit's shelves appear instantly, then get replaced once fresh ones arrive.
    if (!homeCache.has(prefKey)) AsyncStorage.getItem(HOME_KEY).then((v) => {
      try { const c = v && JSON.parse(v); if (live && c?.key === prefKey && !homeCache.has(prefKey)) { homeCache.set(prefKey, c.shelves); setMine((m) => m ?? c.shelves); } } catch {}
    });
    else setMine(homeCache.get(prefKey)!);
    Promise.all(shelvesFor(prefs).map(async (sh) => ({ title: sh.title, tracks: await tasteSongs(sh.q).catch(() => [] as Track[]) })))
      .then((r) => {
        const shelves = r.filter((x) => x.tracks.length > 0);
        if (!shelves.length && homeCache.has(prefKey)) return; // offline / server down: keep what we have
        homeCache.set(prefKey, shelves);
        AsyncStorage.setItem(HOME_KEY, JSON.stringify({ key: prefKey, shelves })).catch(() => {});
        if (live) setMine(shelves);
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefKey]);
  return mine;
}
