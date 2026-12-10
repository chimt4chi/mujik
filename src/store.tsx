import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync, useAudioPlayerStatus } from 'expo-audio';
import { Credit, Track, findAudio, scrobble, setLBToken, setYouTubeKey } from './api';
import { yt, YTEvent } from './yt';
import { track as ping } from './analytics';
import { extendListen, loadHistory, recordListen } from './stats';

type LBConfig = { user: string; token: string };

type Store = {
  queue: Track[];
  index: number;
  current: Track | null;
  playing: boolean;
  position: number;
  duration: number;
  message: string;
  /** true while the current track is only a 30-second preview */
  preview: boolean;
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
  /** credit: which of the track's artists to open (defaults to the first) */
  navReq: { kind: 'artist' | 'album' | 'queue'; track?: Track; credit?: Credit; n: number } | null;
  requestOpen: (kind: 'artist' | 'album' | 'queue', track?: Track, credit?: Credit) => void;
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
  const [preview, setPreview] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [favs, setFavs] = useState<Track[]>([]);
  const [lbCfg, setLbCfg] = useState<LBConfig>({ user: '', token: '' });
  const status = useAudioPlayerStatus(player);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off');
  const shuffleRef = useRef(false), repeatRef = useRef<'off' | 'all' | 'one'>('off');
  // Mirrored for the stable playback callbacks, which only ever read them after a commit.
  useEffect(() => { shuffleRef.current = shuffle; repeatRef.current = repeat; }, [shuffle, repeat]);
  const [navReq, setNavReq] = useState<Store['navReq']>(null);
  const [ytKey, setYtKey] = useState('');
  const [ytMode, setYtMode] = useState(false); // true while the current track plays through the YouTube player
  const [ytS, setYtS] = useState({ playing: false, pos: 0, dur: 0 });
  const ytModeRef = useRef(false);
  const ytAltRef = useRef<string[]>([]); // fallback video ids for the current track
  const volRef = useRef(1);

  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(-1);
  const scrobbled = useRef(false);
  const ytPos = useRef(0);
  const posRef = useRef(0); // seconds played of the current track, for the listening history
  const curRef = useRef<Track | null>(null); // the track playing now, even while the queue is being replaced
  const startedAt = useRef(0); // Unix seconds when the current track began playing (ListenBrainz listened_at)
  const cfgRef = useRef(lbCfg);
  useEffect(() => { cfgRef.current = lbCfg; }, [lbCfg]);
  useEffect(() => { setLBToken(lbCfg.token); }, [lbCfg.token]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true }).catch(() => {});
    loadHistory();
    AsyncStorage.getItem('mujik.favs').then((v) => v && setFavs(JSON.parse(v)));
    AsyncStorage.getItem('mujik.lb').then((v) => v && setLbCfg(JSON.parse(v)));
    AsyncStorage.getItem('mujik.ytkey').then((v) => {
      // A key saved on this device wins; otherwise use an optional build-time default (EXPO_PUBLIC_YOUTUBE_API_KEY).
      const k = v || process.env.EXPO_PUBLIC_YOUTUBE_API_KEY || '';
      if (k) { setYtKey(k); setYouTubeKey(k); }
    });
  }, []);

  const playAt = useCallback(async function run(i: number): Promise<void> {
    const q = queueRef.current;
    if (i < 0 || i >= q.length) return;
    const t = q[i];
    if (scrobbled.current && curRef.current) extendListen(curRef.current.id, posRef.current * 1000); // final play time of the track we're leaving
    curRef.current = t;
    indexRef.current = i; setIndex(i);
    scrobbled.current = false;
    posRef.current = 0;
    player.pause();
    yt.send({ t: 'stop' });
    ytModeRef.current = false; setYtMode(false); setYtS({ playing: false, pos: 0, dur: 0 });
    setPreview(false);
    setMessage('Loading…');
    try {
      const audio = await findAudio(t);
      if (indexRef.current !== i) return;
      if (!audio) {
        ping('play_failed', { title: t.title, artist: t.artist });
        setMessage(`Couldn’t play “${t.title}” — skipping.`);
        return void run(i + 1);
      }
      setPreview(!audio.full);
      startedAt.current = Math.floor(Date.now() / 1000);
      if (audio.yt) {
        ytModeRef.current = true; setYtMode(true);
        yt.send({ t: 'vol', v: volRef.current });
        ytAltRef.current = audio.ytAlt?.slice() || [];
        yt.send({ t: 'load', id: audio.yt });
        setMessage('');
        ping('play', { title: t.title, artist: t.artist, source: 'youtube', full: true });
        scrobble(cfgRef.current.token, 'playing_now', t).catch(() => {});
        return;
      }
      player.replace(audio.url);
      player.play();
      setMessage('');
      ping('play', { title: t.title, artist: t.artist, source: 'stream', full: audio.full });
      try { player.setActiveForLockScreen(true, { title: t.title, artist: t.artist, albumTitle: t.album, artworkUrl: t.art || undefined }); } catch {}
      scrobble(cfgRef.current.token, 'playing_now', t).catch(() => {});
    } catch (e: any) {
      if (__DEV__) console.warn('playAt', e);
      setMessage(`Couldn’t play “${t.title}”.`);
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
    // credit the whole track to the history before anything moves on (the queue may stop here)
    if (scrobbled.current && curRef.current) extendListen(curRef.current.id, posRef.current * 1000);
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
        const alt = ytAltRef.current.shift();
        if (alt) { yt.send({ t: 'load', id: alt }); return; } // e.g. embedding disabled: try the next match
        setMessage('Couldn’t play this song — skipping.');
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
  }, [status.didJustFinish, onEnded]);
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (position > posRef.current) posRef.current = position;
    if (!scrobbled.current && t && duration > 0 && position >= Math.min(duration / 2, 240)) {
      scrobbled.current = true;
      recordListen(t, startedAt.current, position * 1000).catch(() => {}); // local stats
      ping('listen', { title: t.title, artist: t.artist, seconds: Math.round(position) });
      scrobble(cfgRef.current.token, 'single', t, startedAt.current).catch(() => {}); // a failed scrobble shouldn't interrupt listening
    }
  }, [position, duration]);

  const value = useMemo<Store>(() => ({
    queue, index, current: queue[index] ?? null,
    playing, position, duration,
    message, preview, favs, lbCfg,
    playList, next, prev,
    enqueue: (t) => { queueRef.current = [...queueRef.current, t]; setQueue(queueRef.current); setMessage(`Added “${t.title}” to queue`); ping('queue_add', { title: t.title, artist: t.artist }); },
    togglePlay: () => (ytModeRef.current ? yt.send({ t: playing ? 'pause' : 'play' }) : playing ? player.pause() : player.play()),
    seek: (s) => { if (ytModeRef.current) { yt.send({ t: 'seek', s }); setYtS((p) => ({ ...p, pos: s })); } else void player.seekTo(s); },
    volume,
    setVolume: (v) => { const x = Math.max(0, Math.min(1, v)); player.volume = x; volRef.current = x; yt.send({ t: 'vol', v: x }); setVolumeState(x); },
    isFav: (t) => favs.some((f) => f.id === t.id),
    toggleFav: (t) => {
      const liked = favs.some((f) => f.id === t.id);
      const nf = liked ? favs.filter((f) => f.id !== t.id) : [...favs, t];
      setFavs(nf); AsyncStorage.setItem('mujik.favs', JSON.stringify(nf));
      ping(liked ? 'unlike' : 'like', { title: t.title, artist: t.artist });
    },
    saveLB: (c) => { setLbCfg(c); AsyncStorage.setItem('mujik.lb', JSON.stringify(c)); },
    shuffle, repeat,
    toggleShuffle: () => setShuffle((v) => !v),
    cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    navReq,
    requestOpen: (kind, track, credit) => setNavReq({ kind, track, credit, n: Date.now() }),
    clearNav: () => setNavReq(null),
    ytKey,
    saveYtKey: (k) => { const x = k.trim(); setYtKey(x); setYouTubeKey(x); AsyncStorage.setItem('mujik.ytkey', x); },
  }), [queue, index, playing, position, duration, ytKey, shuffle, repeat, navReq, message, preview, favs, lbCfg, volume, playList, next, prev]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
