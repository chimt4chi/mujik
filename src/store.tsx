import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, useAudioPlayerStatus } from 'expo-audio';
import { Track, findAudio, scrobble, setLBToken, setYouTubeKey, ytError } from './api';
import { yt, YTEvent } from './yt';

type LBConfig = { user: string; token: string };

type Store = {
  queue: Track[];
  index: number;
  current: Track | null;
  playing: boolean;
  position: number;
  duration: number;
  message: string;
  fullLength: boolean;
  favs: Track[];
  lbCfg: LBConfig;
  playList: (list: Track[], i: number) => void;
  enqueue: (t: Track) => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  volume: number;
  setVolume: (v: number) => void;
  toggleFav: (t: Track) => void;
  isFav: (t: Track) => boolean;
  saveLB: (c: LBConfig) => void;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  /** A request from anywhere (e.g. the player bar) to open an artist/album page or the queue; the app consumes it. */
  navReq: { kind: 'artist' | 'album' | 'queue'; track?: Track; n: number } | null;
  requestOpen: (kind: 'artist' | 'album' | 'queue', track?: Track) => void;
  clearNav: () => void;
  ytKey: string;
  saveYtKey: (k: string) => void;
};

const Ctx = createContext<Store>(null as unknown as Store);
export const useStore = () => useContext(Ctx);

const player = createAudioPlayer(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(-1);
  const [message, setMessage] = useState('');
  const [fullLength, setFullLength] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [favs, setFavs] = useState<Track[]>([]);
  const [lbCfg, setLbCfg] = useState<LBConfig>({ user: '', token: '' });
  const status = useAudioPlayerStatus(player);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off');
  const shuffleRef = useRef(false), repeatRef = useRef<'off' | 'all' | 'one'>('off');
  shuffleRef.current = shuffle; repeatRef.current = repeat;
  const [navReq, setNavReq] = useState<Store['navReq']>(null);
  const [ytKey, setYtKey] = useState('');
  const [ytMode, setYtMode] = useState(false); // true while the current track plays through the YouTube player
  const [ytS, setYtS] = useState({ playing: false, pos: 0, dur: 0 });
  const ytModeRef = useRef(false);
  const volRef = useRef(1);

  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(-1);
  const scrobbled = useRef(false);
  const ytPos = useRef(0);
  const startedAt = useRef(0); // Unix seconds when the current track began playing (ListenBrainz listened_at)
  const ytKeyRef = useRef('');
  ytKeyRef.current = ytKey;
  const cfgRef = useRef(lbCfg);
  cfgRef.current = lbCfg;
  useEffect(() => { setLBToken(lbCfg.token); }, [lbCfg.token]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
    AsyncStorage.getItem('mujik.favs').then((v) => v && setFavs(JSON.parse(v)));
    AsyncStorage.getItem('mujik.lb').then((v) => v && setLbCfg(JSON.parse(v)));
    AsyncStorage.getItem('mujik.ytkey').then((v) => { if (v) { setYtKey(v); setYouTubeKey(v); } });
  }, []);

  const playAt = useCallback(async (i: number) => {
    const q = queueRef.current;
    if (i < 0 || i >= q.length) return;
    const t = q[i];
    indexRef.current = i; setIndex(i);
    scrobbled.current = false;
    player.pause();
    yt.send({ t: 'stop' });
    ytModeRef.current = false; setYtMode(false); setYtS({ playing: false, pos: 0, dur: 0 });
    setFullLength(false);
    setMessage('Finding stream…');
    try {
      const audio = await findAudio(t);
      if (indexRef.current !== i) return;
      if (!audio) {
        setMessage(`No preview for “${t.title}” — skipping.`);
        return void playAt(i + 1);
      }
      setFullLength(audio.full);
      startedAt.current = Math.floor(Date.now() / 1000);
      if (audio.yt) {
        ytModeRef.current = true; setYtMode(true);
        yt.send({ t: 'vol', v: volRef.current });
        yt.send({ t: 'load', id: audio.yt });
        setMessage('Playing via YouTube');
        scrobble(cfgRef.current.token, 'playing_now', t).catch(() => {});
        return;
      }
      player.replace(audio.url);
      player.play();
      setMessage(audio.full ? '' : ytKeyRef.current ? 'Full track not available — playing 30s preview' + (ytError ? ` (YouTube: ${ytError})` : '') : 'Full track not available — playing 30s preview (add a YouTube key in Profile for full songs)');
      try { player.setActiveForLockScreen(true, { title: t.title, artist: t.artist, albumTitle: t.album, artworkUrl: t.art || undefined }); } catch {}
      scrobble(cfgRef.current.token, 'playing_now', t).catch(() => {});
    } catch (e: any) {
      setMessage('Could not play: ' + e.message);
    }
  }, []);

  const playList = useCallback((list: Track[], i: number) => {
    queueRef.current = list.slice(); setQueue(queueRef.current);
    playAt(i);
  }, [playAt]);

  const next = useCallback(() => {
    const n = queueRef.current.length;
    if (!n) return;
    if (shuffleRef.current && n > 1) {
      let j = indexRef.current;
      while (j === indexRef.current) j = Math.floor(Math.random() * n);
      return void playAt(j);
    }
    if (indexRef.current + 1 >= n) { if (repeatRef.current === 'all') playAt(0); return; }
    playAt(indexRef.current + 1);
  }, [playAt]);
  /** When a track ends: repeat-one replays it, otherwise advance. */
  const onEnded = useCallback(() => {
    if (repeatRef.current === 'one') playAt(indexRef.current); else next();
  }, [playAt, next]);
  const prev = useCallback(() => {
    if (ytModeRef.current) {
      if (ytPos.current > 3 || indexRef.current <= 0) yt.send({ t: 'seek', s: 0 });
      else playAt(indexRef.current - 1);
    } else if (player.currentTime > 3 || indexRef.current <= 0) player.seekTo(0);
    else playAt(indexRef.current - 1);
  }, [playAt]);

  useEffect(() => {
    yt.onEvent = (e: YTEvent) => {
      if (!ytModeRef.current) return;
      if (e.pos !== undefined) ytPos.current = e.pos;
      if (e.error !== undefined) {
        setMessage('YouTube could not play this video — skipping.');
        playAt(indexRef.current + 1);
        return;
      }
      if (e.ended) { onEnded(); return; }
      setYtS((p) => ({ playing: e.playing ?? p.playing, pos: e.pos ?? p.pos, dur: e.dur ?? p.dur }));
    };
    return () => { yt.onEvent = () => {}; };
  }, [playAt, onEnded]);

  const position = ytMode ? ytS.pos : status.currentTime;
  const duration = ytMode ? ytS.dur : status.duration;
  const playing = ytMode ? ytS.playing : status.playing;

  // auto-advance + scrobble at the halfway point (ListenBrainz rule: half the track or 4 minutes)
  useEffect(() => {
    if (status.didJustFinish) onEnded();
  }, [status.didJustFinish]);
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (!scrobbled.current && t && duration > 0 && position >= Math.min(duration / 2, 240)) {
      scrobbled.current = true;
      scrobble(cfgRef.current.token, 'single', t, startedAt.current).catch((e) => setMessage('Scrobble failed: ' + e.message));
    }
  }, [position, duration]);

  const value = useMemo<Store>(() => ({
    queue, index, current: queue[index] ?? null,
    playing, position, duration,
    message, fullLength, favs, lbCfg,
    playList, next, prev,
    enqueue: (t) => { queueRef.current = [...queueRef.current, t]; setQueue(queueRef.current); setMessage(`Added “${t.title}” to queue`); },
    togglePlay: () => (ytModeRef.current ? yt.send({ t: playing ? 'pause' : 'play' }) : playing ? player.pause() : player.play()),
    seek: (s) => { if (ytModeRef.current) { yt.send({ t: 'seek', s }); setYtS((p) => ({ ...p, pos: s })); } else void player.seekTo(s); },
    volume,
    setVolume: (v) => { const x = Math.max(0, Math.min(1, v)); player.volume = x; volRef.current = x; yt.send({ t: 'vol', v: x }); setVolumeState(x); },
    isFav: (t) => favs.some((f) => f.id === t.id),
    toggleFav: (t) => {
      const nf = favs.some((f) => f.id === t.id) ? favs.filter((f) => f.id !== t.id) : [...favs, t];
      setFavs(nf); AsyncStorage.setItem('mujik.favs', JSON.stringify(nf));
    },
    saveLB: (c) => { setLbCfg(c); AsyncStorage.setItem('mujik.lb', JSON.stringify(c)); },
    shuffle, repeat,
    toggleShuffle: () => setShuffle((v) => !v),
    cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    navReq,
    requestOpen: (kind, track) => setNavReq({ kind, track, n: Date.now() }),
    clearNav: () => setNavReq(null),
    ytKey,
    saveYtKey: (k) => { const x = k.trim(); setYtKey(x); setYouTubeKey(x); AsyncStorage.setItem('mujik.ytkey', x); },
  }), [queue, index, playing, position, duration, ytKey, shuffle, repeat, navReq, message, fullLength, favs, lbCfg, volume, playList, next, prev]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
