/**
 * The conversation behind the voice screen (VoiceScreen.tsx, and Speak in TVApp.tsx): it listens, works out what is meant, looks for the
 * song, answers aloud and listens again. Plain commands are understood here (wishes.ts); for the rest it asks the server.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { track } from './analytics';
import { Track, getReady, norm, searchSongs, sentSong, tasteSongs } from './api';
import { authFetch } from './auth';
import { HUMS, listen, warmUp } from './ears';
import { Clip, Heard, Listening } from './hearing';
import { localDoc } from './persist';
import type { Prefs } from './prefs';
import { hush, readyToSpeak, speak } from './speak';
import { press } from './shortcuts';
import { peek } from './store';
import { isTV } from './tv';
import { Line, Plan, atOnce, guess, line, onlyHummed, tongueFor, withSong } from './wishes';

/* ---------- Open or not ---------- */
type Open = false | 'talk' | 'hum';
let open: Open = false;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const setOpen = (o: Open) => { open = o; subs.forEach((f) => f()); };
/** Must be called from a press: browsers hand out the microphone and the voice only then. */
export const openVoice = (how: 'talk' | 'hum' = 'talk') => { warmUp(); readyToSpeak(); setOpen(how); track('voice', { how }); };
export const closeVoice = () => setOpen(false);
export const useVoice = (): Open => useSyncExternalStore(subscribe, () => open, () => false);

/* ---------- What it should listen for, and whether it answers aloud ---------- */
const TONGUE = 'mujik.speechLang', MUTE = 'mujik.voiceMute';
let tongue = 'en-US', mute = false, tastes: string[] = [], known: Promise<void> | null = null;
const settle = () => (known ??= Promise.all([AsyncStorage.getItem(TONGUE), AsyncStorage.getItem(MUTE), localDoc<Prefs>('prefs')]).then(([l, m, p]) => {
  tastes = p?.languages ?? [];
  mute = m === '1';
  let device = 'en-US';
  try { device = (typeof navigator !== 'undefined' && navigator.language) || Intl.DateTimeFormat().resolvedOptions().locale; } catch { /* an engine without languages */ }
  tongue = l || tongueFor(device, tastes);
}).catch(() => {}));

/** What the server has: `hum` stays off until the owner has set that up. */
let able: Promise<{ hum: boolean }> | null = null;
const abilities = () => (able ??= authFetch('/api/voice').then((r) => r.json()).catch(() => { able = null; return { hum: true }; }));

export type Phase = 'idle' | 'listening' | 'humming' | 'thinking' | 'speaking';
export type Talk = {
  phase: Phase; /** heard so far */ words: string; /** the last thing said by either */ you: string; me: string;
  songs: Track[]; tongue: string; mute: boolean; /** counts the times it began to hum */ hums: number; /** the server can recognise a tune */ canHum: boolean;
};
const START: Talk = { phase: 'idle', words: '', you: '', me: '', songs: [], tongue: 'en-US', mute: false, hums: 0, canHum: false };

const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const bare = (title: string) => norm(title.replace(/\s*[([].*$|\s+-\s+.*$/, '')) || norm(title);
const key = (t: Track) => `${norm(t.title)}|${norm(t.artist.split(/,| & /)[0])}`;

/** Songs for some searches: the best of each first. */
async function look(find: string[], max: number): Promise<Track[]> {
  const lists = await Promise.all(find.slice(0, 3).map((q) => tasteSongs(q, max).catch(() => [] as Track[])));
  if (!lists.some((l) => l.length) && find[0]) lists.push(await searchSongs(find[0]).catch(() => [])); // the other catalogues
  const seen = new Set<string>(), out: Track[] = [];
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i] && !seen.has(key(l[i])) && seen.add(key(l[i]))) out.push(l[i]);
  return out.slice(0, max);
}
/** One particular song was asked for, not a mood or an artist. */
const names = (find: string, t: Track) => { const title = norm(t.title); return !!title && ` ${norm(find)} `.includes(` ${title} `); };

export type Conversation = ReturnType<typeof converse>;
/** `show`: something changed. `level`: how loud it is, 0 to 1. `played`: a song was started and the screen is closed. */
export function converse(show: (t: Talk) => void, level: (n: number) => void, played: () => void) {
  let now = START, turn = 0, ear: Listening | null = null, paused = false, left = false;
  const said: { who: 'you' | 'me'; text: string }[] = [];
  const set = (x: Partial<Talk>) => { if (left) return; now = { ...now, ...x }; show(now); };
  /** Whatever was going on is over. */
  const fresh = () => { ear?.cancel(); ear = null; hush(); level(0); return ++turn; };

  const stillMusic = () => { const s = peek(); if (s.playing) { paused = true; s.togglePlay(); } };
  /** Closes the screen. The music goes on, unless something else was asked for. */
  const leave = (goOn = true) => {
    if (left) return;
    fresh(); left = true;
    closeVoice();
    if (goOn && paused && !peek().playing) peek().togglePlay();
  };

  /** Shows an answer and reads it out. False when something else has begun meanwhile. */
  async function tell(text: string, lang: string, t?: Track): Promise<boolean> {
    const me = turn, seen = t ? withSong(text, t.title, t.artist) : text.replace('{song}', '').trim();
    said.push({ who: 'me', text: seen }); // with the song's name, so that "that one" can be understood
    set({ phase: 'speaking', me: seen, words: '' });
    if (!now.mute) await speak(t ? withSong(text, t.title, t.artist, true) : seen, lang).catch(() => {}); // it can be read as well
    else await nap(700);
    return me === turn;
  }
  const own = (k: Line, t?: Track) => tell(line(k, now.tongue), /^(hi|en)/.test(now.tongue) ? now.tongue : 'en-US', t);
  /** An answer from the assistant, unless it named a song itself or left the name out: the name must be that of what was found. */
  const answer = (p: Plan, k: Line, t: Track) => (p.say.includes('{song}') ? tell(p.say, p.lang || now.tongue, t) : own(k, t));
  const rest = () => {
    set({ phase: 'idle', words: '' });
    if (isTV && paused) { paused = false; if (!peek().playing) peek().togglePlay(); } // there the page stays open, and it listens only when asked
  };
  /** Says something and waits for the answer. */
  const ask = async (telling: Promise<boolean>) => { if (await telling) { if (isTV) rest(); else await hear('talk', true); } };

  async function hear(how: 'talk' | 'hum', again = false): Promise<void> {
    const me = fresh();
    await settle();
    stillMusic();
    if (how === 'hum' && !HUMS) { if (await own(isTV ? 'humPhone' : 'update')) rest(); return; }
    if (how === 'hum' && !(await abilities()).hum) { if (me === turn) await ask(own('humOff')); return; }
    if (me !== turn || left) return;
    set({ phase: how === 'hum' ? 'humming' : 'listening', words: '', ...(how === 'hum' ? { hums: now.hums + 1 } : {}) });
    const mine = ear = listen({ hum: how === 'hum', lang: now.tongue, onLevel: (n) => { if (me === turn) level(n); }, onWords: (words) => { if (me === turn) set({ words }); } });
    const h = await mine.done;
    if (me !== turn) return;
    ear = null; level(0);
    await understood(h, how, again);
  }

  async function understood(h: Heard, how: 'talk' | 'hum', again: boolean): Promise<void> {
    if (h.trouble) { if ((again && h.trouble === 'denied') || (await own(h.trouble))) rest(); return; } // some browsers want a press each time
    const words = h.words.trim();
    if (how === 'hum') { if (h.sound && h.clip) return named(h.clip); if (await own('quiet')) rest(); return; }
    if (words && !onlyHummed(words)) return wish(words);
    // no words: a tune, or nothing at all
    if (HUMS && (h.sound || words)) {
      const { hum } = await abilities();
      if (hum && h.clip && h.clip.tune >= 4) return named(h.clip);
      if (hum) { if (await own('tune')) await hear('hum'); return; }
      if (words) { if (await own('humOff')) rest(); return; }
    }
    if (isTV || again) return rest(); // it asked something and nobody answered
    if (await own('quiet')) rest();
  }

  /** Which song is this tune? */
  async function named(clip: Clip): Promise<void> {
    const me = turn;
    set({ phase: 'thinking', words: '', you: '♪', songs: [] });
    const r = await clip.send('/api/voice/hum').catch(() => null);
    if (me !== turn) return;
    const tunes: { title: string; artist: string; score: number }[] = r?.tunes ?? [];
    if (!r?.tunes) { if (await own(r?.off ? 'humOff' : r?.busy ? 'busy' : 'offline')) rest(); return; }
    const songs = await Promise.all(tunes.map((t) => sentSong({ id: 'find', title: t.title, artist: t.artist }).catch(() => null)));
    if (me !== turn) return;
    const list = songs.filter((t): t is Track => !!t);
    track('voice_hum', { found: list.length });
    said.push({ who: 'you', text: '(hums a tune)' });
    if (!list.length) { if (await own('noTune')) rest(); return; }
    set({ songs: list });
    getReady(list[0]);
    await ask(own(tunes[0].score >= 0.72 ? 'isTune' : 'maybeTune', list[0]));
  }

  /** What the listener wants, from the words. */
  async function wish(words: string): Promise<void> {
    const me = turn, store = peek();
    set({ phase: 'thinking', you: words, words: '' });
    let p = atOnce(words, now.songs.length);
    if (!p) {
      const brief = (t: Track) => ({ title: t.title, artist: t.artist });
      const body = JSON.stringify({ words, langs: tastes, playing: store.current ? brief(store.current) : null, offered: now.songs.map(brief), said: said.slice(-6) });
      const r = await Promise.race([
        authFetch('/api/voice/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then((x) => x.json()).catch(() => null),
        nap(13_000).then(() => null),
      ]);
      if (me !== turn) return;
      p = (r?.plan as Plan | undefined) ?? guess(words);
      track('voice_wish', { do: p.do, by: r?.plan ? 'model' : 'rules' });
    }
    said.push({ who: 'you', text: words });
    await carryOut(p);
  }

  async function play(p: Plan, t: Track, list?: Track[]): Promise<void> {
    getReady(t);
    if (!(await answer(p, 'play', t))) return;
    if (list) peek().playList(list, 0); else peek().playRadio(t);
    leave(false);
    played();
  }

  async function carryOut(p: Plan): Promise<void> {
    const me = turn, store = peek(), t = store.current;
    const simply = (f: () => void, goOn = false) => { f(); leave(goOn); };
    switch (p.do) {
      case 'pause': return simply(() => { if (peek().playing) peek().togglePlay(); });
      case 'resume': return t ? simply(() => { if (!peek().playing) peek().togglePlay(); }) : ask(own('idle'));
      case 'next': return t ? simply(() => store.next()) : ask(own('idle'));
      case 'previous': return t ? simply(() => store.prev()) : ask(own('idle'));
      case 'louder': return simply(() => store.setVolume(Math.min(1, store.volume + 0.2)), true);
      case 'quieter': return simply(() => store.setVolume(Math.max(0, store.volume - 0.2)), true);
      case 'lyrics': return t ? simply(() => setTimeout(() => { if (!peek().lyricsOpen) press('l'); }, 600), true) : ask(own('idle'));
      case 'bye': return leave();
      case 'hum': if (await own('humNow')) await hear('hum'); return;
      case 'like':
        if (!t) return ask(own('idle'));
        if (!store.favs.some((x) => x.id === t.id)) store.toggleFav(t);
        if (await own('liked')) leave();
        return;
      case 'liked':
        if (!store.favs.length) return ask(own('noLiked'));
        return simply(() => store.playList(store.favs, 0));
      case 'yes': {
        const pick = now.songs[Math.max(1, p.pick) - 1];
        return pick ? play(p, pick) : ask(own('sorry'));
      }
      case 'no': {
        const [not, ...others] = now.songs, same = (t: Track) => !!not && bare(t.title) === bare(not.title);
        const songs = [...others.filter((t) => !same(t)), ...others.filter(same)]; // other songs before other versions of that one
        set({ songs });
        if (songs[0]) getReady(songs[0]);
        return ask(songs[0] ? own('other', songs[0]) : own('noMore'));
      }
      case 'chat': return ask(p.say ? tell(p.say, p.lang || now.tongue) : own('sorry'));
    }
    // the rest is about a song that has to be found first, or that is there already
    let songs = p.find.length ? await look(p.find, p.do === 'play' ? 15 : 5) : now.songs.length ? [now.songs[Math.max(1, p.pick) - 1] ?? now.songs[0]] : t ? [t] : [];
    if (me !== turn) return;
    if (!songs.length) return ask(own('noSong'));
    const first = songs.findIndex((x) => p.find.some((q) => names(q, x)));
    if (first > 0) songs = [songs[first], ...songs.filter((_, i) => i !== first)];
    if (p.do === 'queue' || p.do === 'next_up') {
      if (p.do === 'queue') store.enqueue(songs[0]); else store.playNext(songs[0]);
      set({ songs: [] });
      if (await answer(p, p.do === 'queue' ? 'queued' : 'nextUp', songs[0])) leave();
      return;
    }
    set({ songs: songs.slice(0, 5) });
    if (p.do === 'play') return play(p, songs[0], first < 0 && songs.length > 1 ? songs : undefined);
    getReady(songs[0]);
    await ask(answer(p, 'offer', songs[0]));
  }

  return {
    start: async (how: 'talk' | 'hum') => {
      void abilities().then(({ hum }) => set({ canHum: hum }));
      await settle();
      set({ tongue, mute, me: isTV ? '' : line(how === 'hum' ? 'humNow' : 'ready', tongue) });
      await hear(how);
    },
    talk: () => { warmUp(); void hear('talk'); },
    hum: () => { warmUp(); set({ me: line('humNow', now.tongue) }); void hear('hum'); },
    /** As if it had been said. */
    wish: (words: string) => { fresh(); stillMusic(); void wish(words); },
    /** The microphone was pressed while it listens: that was all. */
    enough: () => ear?.stop(),
    /** Stops talking or thinking. */
    quiet: () => { fresh(); rest(); },
    choose: (t: Track) => { fresh(); peek().playRadio(t); leave(false); played(); },
    speakIn: (code: string) => { tongue = code; void AsyncStorage.setItem(TONGUE, code); set({ tongue: code }); void hear('talk'); },
    setMute: (on: boolean) => { mute = on; void AsyncStorage.setItem(MUTE, on ? '1' : '0'); if (on) hush(); set({ mute: on }); },
    leave,
    over: () => left,
  };
}
