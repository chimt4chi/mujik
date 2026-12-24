import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { hideVideo, revealVideo, setVideoOpen, useVideoOpen, videoJumped, videoStarted } from './video';
import { AppState, DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import { API_BASE } from './config';
import { createAudioPlayer, setAudioModeAsync, useAudioPlayerStatus } from 'expo-audio';
import { Credit, Track, findAudio, findMusicVideos, suggestSongs, youtubeFind } from './api';
import { yt, YTEvent } from './yt';
import { isTV } from './tv';
import { after, runDue } from './timers';
import { track as ping } from './analytics';
import { extendListen, getHistory, loadHistory, recordListen } from './stats';
import { loadDoc, saveDoc, flushDocs } from './persist';
import { loadPlaylists } from './playlists';


type Store = {
  queue: Track[];
  index: number;
  current: Track | null;
  /** looking up the song that was just picked */
  resolving: boolean;
  playing: boolean;
  position: number;
  duration: number;
  message: string;
  /** true while the current track is only a 30-second preview */
  preview: boolean;
  favs: Track[];
  playList: (list: Track[], i: number) => void;
  enqueue: (t: Track) => void;
  /** Queue a song to play right after the current one. */
  playNext: (t: Track) => void;
  /** Drag-and-drop reorder: move the upcoming song at rom so it sits before the song at 	o (	o = queue length means the end). */
  moveQueue: (from: number, to: number) => void;
  /** Remove an upcoming song (by its index in the queue). */
  removeFromQueue: (i: number) => void;
  /** Play one song and let the queue fill itself with songs like it (used for search results). */
  playRadio: (t: Track) => void;
  /** Show a short message in the player bar. */
  notify: (m: string) => void;
  /** Take over playback handed from another device. */
  adopt: (s: { queue: Track[]; index: number; pos: number; shuffle?: boolean; repeat?: 'off' | 'all' | 'one' }) => void;
  pause: () => void;
  /** Re-read liked songs after another device changed them. */
  reloadFavs: () => void;
  togglePlay: () => void;
  next: () => void;
  prev: () => void;
  seek: (sec: number) => void;
  /** the current song is playing through YouTube, so it has a video to show */
  hasVideo: boolean;
  /** the video is on, here or on the device being controlled */
  videoOn: boolean;
  /** Shows or hides it there. */
  showVideo: (on: boolean) => void;
  volume: number;
  setVolume: (v: number) => void;
  toggleFav: (t: Track) => void;
  isFav: (t: Track) => boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  /** A request from anywhere (e.g. the player bar) to open an artist/album page or the queue; the app consumes it. */
  /** credit: which of the track's artists to open (defaults to the first) */
  navReq: { kind: 'artist' | 'album' | 'queue'; track?: Track; credit?: Credit; n: number } | null;
  requestOpen: (kind: 'artist' | 'album' | 'queue', track?: Track, credit?: Credit) => void;
  clearNav: () => void;
  /** Full-screen lyrics view (desktop); the player bar stays visible under it. */
  lyricsOpen: boolean;
  setLyricsOpen: (v: boolean) => void;
  /** Side queue panel (desktop). */
  queueOpen: boolean;
  setQueueOpen: (v: boolean) => void;
};

const Ctx = createContext<Store>(null as unknown as Store);
/** Lets the device sync show another device's song in this one's player (see connect.tsx). */
export const StoreContext = Ctx;
export type { Store };
export const useStore = () => useContext(Ctx);

const player = createAudioPlayer(null);
/**
 * Background playback on Android. YouTube plays inside a web view, which Android stops soon after the screen turns off. A silent
 * looping clip played by expo-audio keeps the app's media service (and its notification with play/pause) alive for as long as a
 * YouTube song plays. Pausing from the notification pauses the song.
 */
const keepAlive = Platform.OS === 'web' ? null : createAudioPlayer(require('../assets/silence.wav'));
/** Keeps the silent player running on its short looping clip: between songs, and if the song-length file runs out first. */
function loopSilence() {
  if (!keepAlive) return;
  keepAlive.replace(require('../assets/silence.wav'));
  keepAlive.loop = true;
  keepAlive.play();
}
if (keepAlive) keepAlive.loop = true;
/** Buttons on the lock screen besides play/pause and the seek bar (next and previous need an APK built with patches/expo-audio). */
const LOCK_BUTTONS = { showNextTrack: true, showPreviousTrack: true, showSeekForward: false, showSeekBackward: false };
type RemoteCommand = { action: 'next' | 'previous' | 'play' | 'pause' | 'like' | 'seek'; position?: number | null };
const onRemote = (p: typeof player, fn: (c: RemoteCommand) => void) => (p as any).addListener('remoteCommand', fn) as { remove: () => void };
/** `liked` draws the heart button, filled or not (APKs built before it was added ignore it). */
const lockMeta = (t: Track | undefined, favs: Track[]) => ({
  title: t?.title || 'Mujik', artist: t?.artist, albumTitle: t?.album, artworkUrl: t?.art || undefined,
  ...(t ? { liked: favs.some((f) => f.id === t.id) } : {}),
});
const SESSION = 'mujik.session';
const MAX_FAILS = 3;
const STOPPED = 'Several songs wouldn’t play, so playback stopped. Pick a song to try again.';

const seekYt = (s: number) => { yt.send({ t: 'seek', s }); videoJumped(); };

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(-1);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(false);
  const [volume, setVolumeState] = useState(1);
  const [favs, setFavs] = useState<Track[]>([]);
  const status = useAudioPlayerStatus(player);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<'off' | 'all' | 'one'>('off');
  const shuffleRef = useRef(false), repeatRef = useRef<'off' | 'all' | 'one'>('off');
  // Mirrored for the stable playback callbacks, which only ever read them after a commit.
  useEffect(() => { shuffleRef.current = shuffle; repeatRef.current = repeat; }, [shuffle, repeat]);
  const [navReq, setNavReq] = useState<Store['navReq']>(null);
  const [ytMode, setYtMode] = useState(false); // true while the current track plays through the YouTube player
  const [ytS, setYtS] = useState({ playing: false, pos: 0, dur: 0 });
  const ytModeRef = useRef(false);
  const ytIdRef = useRef(''); // the audio upload loaded for the current song
  const videoFor = useRef(''); // song already switched to its music video
  const onVideo = useRef(false); // the music video, not the audio upload, is loaded
  const videoWanted = useRef(false);
  const switching = useRef(0); // when the other cut of the song was asked for; until it starts, the player looks stopped but isn't
  const videoAlts = useRef<string[]>([]); // other videos of the song, for when YouTube refuses to play one here
  const videoShown = useRef(false); // what is loaded is worth looking at: the music video, or a song that has only that
  const ytAltRef = useRef<string[]>([]); // fallback video ids for the current track
  const volRef = useRef(1);
  const userPaused = useRef(false); // the listener (not the system) paused the song
  const resumes = useRef<number[]>([]); // times of recent automatic restarts
  const failsRef = useRef(0); // songs in a row that would not play; stops a broken player from racing through the queue
  const searchedRef = useRef<Track | null>(null); // the song already searched for another upload
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  /** true from the moment a song is picked until its audio has been found; the bar then shows the song's own length, not the previous audio's */
  const [resolving, setResolving] = useState(false);
  /** After a refresh the last song is shown paused at its saved spot; this holds that spot until the user presses play. */
  const [resume, setResumeState] = useState<{ pos: number } | null>(null);
  const resumeRef = useRef<{ pos: number } | null>(null);
  const setResume = (r: { pos: number } | null) => { resumeRef.current = r; setResumeState(r); };

  const queueRef = useRef<Track[]>([]);
  const indexRef = useRef(-1);
  const scrobbled = useRef(false);
  const ytPos = useRef(0);
  const posRef = useRef(0); // seconds played of the current track, for the listening history
  const curRef = useRef<Track | null>(null); // the track playing now, even while the queue is being replaced
  const startedAt = useRef(0); // Unix seconds when the current track began playing (ListenBrainz listened_at)

  useEffect(() => {
    // Must not claim the sound for itself: YouTube's player does, and the silent player losing it looks like a press on pause.
    setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
    if (Platform.OS === 'android' && !isTV && Number(Platform.Version) >= 33) PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as never).catch(() => {}); // lets the player notification show
    loadHistory();
    void loadPlaylists();
    loadDoc<Track[]>('favs').then((v) => Array.isArray(v) && setFavs(v));
    loadDoc<any>('session').then((v) => {
      if (!v || queueRef.current.length) return;
      try {
        const ss = v as { queue: Track[]; index: number; pos: number; volume?: number; shuffle?: boolean; repeat?: 'off' | 'all' | 'one' };
        if (!ss.queue?.length || !ss.queue[ss.index]) return;
        queueRef.current = ss.queue; setQueue(ss.queue);
        indexRef.current = ss.index; setIndex(ss.index);
        curRef.current = ss.queue[ss.index];
        if (typeof ss.volume === 'number') { player.volume = ss.volume; volRef.current = ss.volume; setVolumeState(ss.volume); }
        if (ss.shuffle) setShuffle(true);
        if (ss.repeat) setRepeat(ss.repeat);
        posRef.current = ss.pos || 0;
        setResume({ pos: ss.pos || 0 });
      } catch {}
    });
  }, []);

  // Signing out unmounts this provider: stop whatever is playing.
  useEffect(() => () => { try { player.pause(); } catch {} yt.send({ t: 'stop' }); setVideoOpen(false); }, []);
  useEffect(() => { if (!ytMode && !resolving) setVideoOpen(false); }, [ytMode, resolving]);

  /** Loads a video, and makes sure that it starts: a page that stopped answering, or a lost request, would otherwise stay silent for good. */
  const started = useRef(true), unwatch = useRef(() => {});
  const loadYt = useCallback((id: string, start = 0) => {
    const cmd = { t: 'load' as const, id, ...(start > 1 ? { start } : {}) };
    unwatch.current();
    started.current = false;
    yt.send(cmd);
    if (Platform.OS === 'web') return; // a browser may be waiting for a click, which is not a fault
    const song = curRef.current;
    const watch = (ms: number, then: () => void) => {
      unwatch.current = after(ms, () => { if (!started.current && !userPaused.current && ytModeRef.current && curRef.current === song) then(); });
    };
    watch(10_000, () => {
      yt.send({ t: 'play' });
      watch(8_000, () => {
        if (AppState.currentState === 'active') { yt.reset(); yt.send({ t: 'vol', v: volRef.current }); } // a new page can only be put up while the app is on screen
        yt.send(cmd);
        watch(15_000, () => yt.onEvent({ error: -1, playing: false }));
      });
    });
  }, []);

  const playAt = useCallback(async function run(i: number, startAt = 0): Promise<void> {
    const q = queueRef.current;
    if (i < 0 || i >= q.length) return;
    const t = q[i];
    if (scrobbled.current && curRef.current) extendListen(curRef.current.id, posRef.current * 1000); // final play time of the track we're leaving
    setResume(null);
    setResolving(true);
    curRef.current = t;
    indexRef.current = i; setIndex(i);
    scrobbled.current = false;
    userPaused.current = false;
    searchedRef.current = null;
    posRef.current = 0;
    player.pause();
    yt.send({ t: 'stop' });
    ytModeRef.current = false; setYtMode(false); setYtS({ playing: false, pos: 0, dur: 0 });
    switching.current = 0;
    videoFor.current = ''; onVideo.current = videoShown.current = false; hideVideo();
    setPreview(false);
    setMessage('Loading…');
    try {
      const audio = await findAudio(t);
      if (indexRef.current !== i) return;
      if (!audio) {
        ping('play_failed', { title: t.title, artist: t.artist });
        setResolving(false);
        if (++failsRef.current >= MAX_FAILS) { setMessage(STOPPED); return; }
        setMessage(`Couldn’t play “${t.title}” — skipping.`);
        return void run(i + 1);
      }
      setPreview(!audio.full);
      startedAt.current = Math.floor(Date.now() / 1000);
      if (audio.yt) {
        ytModeRef.current = true; setYtMode(true);
        yt.send({ t: 'vol', v: volRef.current });
        ytAltRef.current = audio.ytAlt?.slice() || [];
        loadYt(audio.yt, startAt);
        ytIdRef.current = audio.yt;
        setResolving(false);
        setMessage('');
        ping('play', { title: t.title, artist: t.artist, source: 'youtube', full: true });
        return;
      }
      player.replace(audio.url);
      setResolving(false);
      player.play();
      if (startAt > 1) void player.seekTo(startAt);
      setMessage(audio.warn || '');
      ping('play', { title: t.title, artist: t.artist, source: 'stream', full: audio.full });
      try { player.setActiveForLockScreen(true, lockMeta(t, favsRef.current), LOCK_BUTTONS); } catch {}
    } catch (e: any) {
      if (__DEV__) console.warn('playAt', e);
      setResolving(false);
      setMessage(`Couldn’t play “${t.title}”.`);
    }
  }, [loadYt]);

  const favsRef = useRef<Track[]>([]);
  useEffect(() => { favsRef.current = favs; }, [favs]);
  const toggleFav = useCallback((t: Track) => {
    const all = favsRef.current, liked = all.some((f) => f.id === t.id);
    const nf = liked ? all.filter((f) => f.id !== t.id) : [...all, t];
    favsRef.current = nf; // a second press may come before the next render
    setFavs(nf); saveDoc('favs', nf);
    ping(liked ? 'unlike' : 'like', { title: t.title, artist: t.artist });
  }, []);
  const refilling = useRef<Promise<number> | null>(null);
  /** Append songs the listener is likely to want next (related to the current song + their most played artists). Returns how many were added. */
  const refill = useCallback((): Promise<number> => {
    if (refilling.current) return refilling.current;
    const seed = queueRef.current[indexRef.current];
    if (!seed) return Promise.resolve(0);
    const hist = getHistory(), now = Date.now() / 1000;
    const exclude = new Set([...queueRef.current.map((t) => t.id), ...hist.slice(0, 30).map((l) => l.id)]);
    const recent = new Set(hist.filter((l) => now - l.at < 86400).map((l) => l.id));    const p = suggestSongs(seed, { exclude, recent, history: hist.slice(0, 400), favs: favsRef.current })
      .then((list) => {
        const have = new Set(queueRef.current.map((t) => t.id));
        const fresh = list.filter((t) => !have.has(t.id));
        if (fresh.length) { queueRef.current = [...queueRef.current, ...fresh]; setQueue(queueRef.current); }
        return fresh.length;
      })
      .catch(() => 0)
      .finally(() => { refilling.current = null; });
    refilling.current = p;
    return p;
  }, []);
  const playList = useCallback((list: Track[], i: number) => {
    failsRef.current = 0;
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
    if (indexRef.current + 1 >= n) {
      if (repeatRef.current === 'all') playAt(0);
      else void refill().then((c) => { if (c) playAt(indexRef.current + 1); }); // autoplay: keep the music going
      return;
    }
    playAt(indexRef.current + 1);
  }, [playAt, refill]);
  /** When a track ends: repeat-one replays it, otherwise advance. */
  const onEnded = useCallback(() => {
    // credit the whole track to the history before anything moves on (the queue may stop here)
    if (scrobbled.current && curRef.current) extendListen(curRef.current.id, posRef.current * 1000);
    if (repeatRef.current === 'one') playAt(indexRef.current); else next();
  }, [playAt, next]);
  const prev = useCallback(() => {
    if (ytModeRef.current) {
      if (ytPos.current > 3 || indexRef.current <= 0) seekYt(0);
      else playAt(indexRef.current - 1);
    } else if (player.currentTime > 3 || indexRef.current <= 0) player.seekTo(0);
    else playAt(indexRef.current - 1);
  }, [playAt]);

  useEffect(() => {
    // at most 3 automatic restarts a minute
    const allowResume = () => {
      const now = Date.now();
      resumes.current = resumes.current.filter((t) => now - t < 60_000);
      return resumes.current.length < 3 && resumes.current.push(now) > 0;
    };
    yt.onEvent = (e: YTEvent) => {
      runDue(); // the silent player may be stuck; the song's own reports keep the timers going too
      if (!ytModeRef.current) return;
      if (e.gone) {
        const pos = ytPos.current;
        switching.current = 0;
        onVideo.current = videoShown.current = false; videoFor.current = ''; setVideoOpen(false); hideVideo();
        yt.send({ t: 'vol', v: volRef.current });
        if (userPaused.current) { // carry on from here once play is pressed
          unwatch.current();
          setYtS((p) => ({ ...p, playing: false }));
          setResume({ pos });
        } else loadYt(ytIdRef.current, pos);
        return;
      }
      if (e.playing) started.current = true;
      if (switching.current) {
        // show the song going on from where it was, not a pause at 0:00
        if (!e.start && !e.ended && e.error === undefined && !userPaused.current && Date.now() - switching.current < 8000) return;
        switching.current = 0;
      }
      if (e.pos !== undefined) ytPos.current = e.pos;
      if (e.playing) failsRef.current = 0;
      // paused, YouTube draws its own button over the picture: the cover takes its place until the song goes on
      if (e.playing === false) hideVideo();
      else if (e.start) { videoStarted(); if (videoShown.current) revealVideo(); }
      // The page can be paused by Android when the app goes to the background. If nobody asked for that, start it again.
      if (e.playing === false && !e.ended && e.error === undefined && !userPaused.current && AppState.currentState !== 'active' && allowResume()) {
        yt.send({ t: 'play' }); // straight away: Android holds back JS timers while the screen is locked
        return;
      }
      if (e.error !== undefined) {
        if (onVideo.current) {
          const other = videoAlts.current.shift();
          if (other) { switching.current = Date.now(); loadYt(other, ytPos.current); return; }
          onVideo.current = videoShown.current = false; setVideoOpen(false); // back to the audio upload
          setMessage('YouTube doesn’t allow this video to play here.'); setTimeout(() => setMessage(''), 4000);
        }
        const alt = ytAltRef.current.shift();
        if (alt) { loadYt(alt); return; } // e.g. embedding disabled: try the next match
        const i = indexRef.current, t = queueRef.current[i];
        const giveUp = () => {
          if (++failsRef.current >= MAX_FAILS) { setMessage(STOPPED); return; }
          setMessage('Couldn’t play this song — skipping.');
          playAt(i + 1);
        };
        // A picked song arrives with a single video id: before giving up on it, search once for other uploads of the same song.
        if (!t?.yt || searchedRef.current === t) return giveUp();
        searchedRef.current = t;
        setMessage('Trying another version…');
        void youtubeFind(t).catch(() => [] as string[]).then((ids) => {
          if (indexRef.current !== i || queueRef.current[i] !== t) return;
          const [first, ...rest] = ids.filter((id) => id !== t.yt);
          if (!first) return giveUp();
          ytAltRef.current = rest;
          setMessage('');
          loadYt(first);
        });
        return;
      }
      if (e.ended) { onEnded(); return; }
      setYtS((p) => ({ playing: e.playing ?? p.playing, pos: e.pos ?? p.pos, dur: e.dur ?? p.dur }));
    };
    return () => { yt.onEvent = () => {}; };
  }, [playAt, onEnded, loadYt]);

  const trackSecs = (queue[index]?.ms || 0) / 1000;
  const ownAt = useRef(0), lockOn = useRef(false);
  const wanted = useRef(false); // what the app itself last asked the silent player to do
  const swapping = useRef(false); // while it loads another file, what it reports means nothing
  const seen = useRef({ pos: 0, at: 0 }), syncedAt = useRef(0); // its position, to tell a lock-screen seek from drift
  // The silent file is as long as the song, so the lock screen shows the real length and its seek bar moves and works.
  const silentFor = useRef(0);
  const songSecs = ytMode ? Math.ceil(ytS.dur || trackSecs) : 0;
  useEffect(() => {
    if (!keepAlive || !songSecs || !ytS.playing || silentFor.current === songSecs) return;
    silentFor.current = songSecs;
    swapping.current = true;
    ownAt.current = syncedAt.current = Date.now();
    try {
      keepAlive.loop = false;
      keepAlive.replace({ uri: `${API_BASE}/api/silence?s=${songSecs + 1}` });
      if (ytPos.current > 1) void keepAlive.seekTo(ytPos.current).catch(() => {});
      if (wanted.current) keepAlive.play();
      // no connection for it: the short clip from the app itself keeps Android from suspending the app
      return after(8000, () => { if (swapping.current && wanted.current && !keepAlive.playing) { silentFor.current = 0; loopSilence(); } });
    } catch {}
  }, [songSecs, ytS.playing]);
  const heard = useRef(false); // what it last reported
  const curId = queue[index]?.id;
  // A song is being looked up or has not started yet. Pausing the silent player now would let Android suspend the app, and the
  // next song would never start while the phone is locked.
  const between = resolving || (ytMode && !ytS.playing && ytS.pos === 0 && !userPaused.current);
  useEffect(() => {
    if (!keepAlive) return;
    ownAt.current = Date.now();
    if (between) {
      try {
        wanted.current = true;
        swapping.current = true;
        silentFor.current = 0;
        void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'mixWithOthers' }).catch(() => {}); // see above
        loopSilence();
        if (lockOn.current) keepAlive.updateLockScreenMetadata(lockMeta(queueRef.current[indexRef.current], favsRef.current)); // show the next song at once
      } catch {}
      return;
    }
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: ytMode || resumeRef.current || !queueRef.current.length ? 'mixWithOthers' : 'doNotMix' }).catch(() => {});
    const t = queueRef.current[indexRef.current];
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (ytMode && ytS.playing) {
        wanted.current = true;
        keepAlive.play();
        const meta = lockMeta(t, favsRef.current);
        const show = () => {
          try {
            // Attach the controls once. Attaching again rebuilds Android's media session on every play and pause, and the
            // lock-screen buttons stop responding; a new song only needs new details.
            if (lockOn.current) keepAlive.updateLockScreenMetadata(meta);
            else keepAlive.setActiveForLockScreen(true, meta, LOCK_BUTTONS);
            lockOn.current = true;
          } catch {}
        };
        // The notification can only be attached to a player that is already running, hence the short wait the first time
        // (the app is on screen then). Later changes, possibly made while locked, are applied at once.
        if (lockOn.current) show(); else timer = setTimeout(show, 400);
      } else {
        wanted.current = false;
        keepAlive.pause();
        if (!ytMode && lockOn.current) { keepAlive.clearLockScreenControls(); lockOn.current = false; }
      }
    } catch {}
    return () => clearTimeout(timer);
  }, [ytMode, ytS.playing, curId, between]);
  useEffect(() => {
    if (!keepAlive) return;
    // Pause and play on the lock screen act on this silent player; pass them on to the song.
    const sub = keepAlive.addListener('playbackStatusUpdate', (st) => {
      runDue(); // ordinary timers are frozen while the phone is locked
      // the end of the silent file is not a press on the lock screen: carry on until the song itself ends
      if (st.didJustFinish) { if (wanted.current) { swapping.current = true; silentFor.current = 0; loopSilence(); } return; }
      if (st.isBuffering || !st.isLoaded || (st.duration > 5 && st.currentTime >= st.duration - 0.5)) return;
      if (swapping.current) {
        if (st.playing !== wanted.current) return;
        swapping.current = false;
        heard.current = st.playing;
        seen.current = { pos: st.currentTime, at: Date.now() };
      }
      if (silentFor.current && ytModeRef.current && !resumeRef.current) {
        const now = Date.now();
        const expected = seen.current.pos + (heard.current ? (now - seen.current.at) / 1000 : 0);
        seen.current = { pos: st.currentTime, at: now };
        if (now - syncedAt.current > 1500) {
          if (Math.abs(st.currentTime - expected) > 2.5) { // moved with the lock screen's seek bar
            syncedAt.current = now;
            ytPos.current = st.currentTime;
            seekYt(st.currentTime);
          } else if (Math.abs(st.currentTime - ytPos.current) > 3) { // the song was moved in the app, or buffered
            syncedAt.current = now;
            void keepAlive.seekTo(ytPos.current).catch(() => {});
          }
        }
      }
      // Only a change counts (the player repeats its state while playing), and only one the app did not ask for itself.
      // A press is reported once, so it must not be dropped for arriving soon after one of our own changes.
      const changed = st.playing !== heard.current;
      heard.current = st.playing;
      if (!changed || st.playing === wanted.current || !ytModeRef.current || resumeRef.current || Date.now() - ownAt.current < 150) return;
      wanted.current = st.playing;
      userPaused.current = !st.playing;
      yt.send({ t: st.playing ? 'play' : 'pause' });
    });
    return () => sub.remove();
  }, []);

  // What is pressed on the lock screen, reported directly by the patched player. Older APKs never send this and rely on the
  // status listener above, which also covers headphones being unplugged.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const skip = (c: RemoteCommand) => {
      if (c.action === 'next') next(); else if (c.action === 'previous') prev();
      else if (c.action === 'like') { const t = queueRef.current[indexRef.current]; if (t) toggleFav(t); }
    };
    const subs = [onRemote(player, skip)];
    if (keepAlive) subs.push(onRemote(keepAlive, (c) => {
      skip(c);
      if (c.action === 'play' && resumeRef.current) return void playAt(indexRef.current, resumeRef.current.pos); // left over from before a restart
      if (!ytModeRef.current || resumeRef.current) return;
      if (c.action === 'seek' && typeof c.position === 'number' && silentFor.current) {
        const pos = Math.max(0, c.position);
        syncedAt.current = Date.now() + 3000; // time for the song to get there; until then its old position must not pull the bar back
        seen.current = { pos, at: Date.now() };
        ytPos.current = pos;
        seekYt(pos);
        setYtS((p) => ({ ...p, pos }));
      } else if (c.action === 'play' || c.action === 'pause') {
        const on = c.action === 'play';
        wanted.current = on;
        userPaused.current = !on;
        yt.send({ t: c.action });
      }
    }));
    // After a restart there are no lock screen controls until something plays, so the Play key only reaches the open app.
    subs.push(DeviceEventEmitter.addListener('onHWKeyEvent', (e: { eventType: string; eventKeyAction: number }) => {
      if (e.eventKeyAction === 0 && (e.eventType === 'play' || e.eventType === 'playPause') && resumeRef.current) void playAt(indexRef.current, resumeRef.current.pos);
    }));
    return () => subs.forEach((s) => s.remove());
  }, [next, prev, toggleFav, playAt]);
  // Liked or unliked, here or on the lock screen: fill or empty the heart there.
  const curLiked = favs.some((f) => f.id === curId);
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (Platform.OS === 'web' || !t) return;
    try {
      if (!ytModeRef.current) player.updateLockScreenMetadata(lockMeta(t, favsRef.current));
      else if (lockOn.current) keepAlive?.updateLockScreenMetadata(lockMeta(t, favsRef.current));
    } catch {}
  }, [curLiked]);

  // Look the music video up as soon as a song plays, so that pressing the video button switches to it without a search.
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (ytMode && ytS.playing && t) void findMusicVideos(t).catch(() => {});
  }, [ytMode, ytS.playing, curId]);

  // While the video is on screen, swap the audio upload (just the cover art) for the official music video.
  const videoOpen = useVideoOpen();
  // Closing the video goes back to the audio upload: the video is a different cut, so lyrics timing would not match it.
  videoWanted.current = videoOpen;
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (!ytMode || !ytS.playing || !t) return;
    const load = (id: string) => {
      switching.current = Date.now();
      setYtS((p) => ({ ...p, dur: 0 })); // the other cut has its own length
      loadYt(id, ytPos.current);
    };
    if (!videoOpen) {
      videoFor.current = '';
      videoShown.current = false; hideVideo();
      if (onVideo.current) { onVideo.current = false; load(ytIdRef.current); }
      return;
    }
    if (videoFor.current === t.id) return;
    videoFor.current = t.id;
    void findMusicVideos(t).catch(() => [] as string[]).then(([id, ...others]) => {
      if (queueRef.current[indexRef.current] !== t || !ytModeRef.current || !videoWanted.current) return;
      if (!id) { setVideoOpen(false); setMessage('No music video found for this song.'); setTimeout(() => setMessage(''), 4000); return; }
      videoAlts.current = others;
      videoShown.current = true;
      if (id === ytIdRef.current) { revealVideo(); return; }
      ytAltRef.current = [ytIdRef.current, ...ytAltRef.current]; // if the video refuses to embed, go back to the audio
      onVideo.current = true;
      load(id);
    });
  }, [videoOpen, ytMode, ytS.playing, curId, loadYt]);

  const position = resume ? resume.pos : resolving ? 0 : ytMode ? ytS.pos : status.currentTime;
  // until the player reports the real length, show the song's own: never the length of the previous audio (e.g. a 30 s preview)
  const duration = resume || resolving ? trackSecs : ytMode ? ytS.dur || trackSecs : status.duration;
  const playing = resume ? false : ytMode ? ytS.playing : status.playing;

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
    }
  }, [position, duration]);

  // Keep a few suggestions queued after the current song.
  useEffect(() => {
    if (index >= 0 && queue.length - index - 1 < 3) void refill();
  }, [index, queue.length, refill]);

  // Remember the queue and spot so a refresh or crash can pick up where it left off.
  const lastSave = useRef(0);
  const save = useCallback(() => {
    const q = queueRef.current, i = indexRef.current;
    if (!q.length || i < 0) return;
    lastSave.current = Date.now();
    const pos = resumeRef.current ? resumeRef.current.pos : posRef.current;
    saveDoc('session', { queue: q.slice(0, 200), index: i, pos, volume: volRef.current, shuffle: shuffleRef.current, repeat: repeatRef.current });
  }, []);
  /** Page closing: save the spot and send everything that is still waiting. */
  const saveNow = useCallback(() => { save(); void flushDocs(); }, [save]);
  useEffect(() => { save(); }, [queue, index, shuffle, repeat, volume, save]);
  useEffect(() => { if (playing && Date.now() - lastSave.current > 3000) save(); }, [position, playing, save]);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('beforeunload', saveNow); window.addEventListener('pagehide', saveNow);
    return () => { window.removeEventListener('beforeunload', saveNow); window.removeEventListener('pagehide', saveNow); };
  }, [saveNow]);

  const value = useMemo<Store>(() => ({
    queue, index, resolving: between, current: queue[index] ?? null,
    playing, position, duration,
    message, preview, favs,
    playList, next, prev,
    adopt: (ss) => {
      if (!ss.queue?.[ss.index]) return;
      queueRef.current = ss.queue.slice(); setQueue(queueRef.current);
      setShuffle(!!ss.shuffle); setRepeat(ss.repeat || 'off');
      void playAt(ss.index, ss.pos);
    },
    pause: () => { userPaused.current = true; if (resumeRef.current) return; if (ytModeRef.current) yt.send({ t: 'pause' }); else player.pause(); },
    reloadFavs: () => { void loadDoc<Track[]>('favs').then((v) => Array.isArray(v) && setFavs(v)); },
    enqueue: (t) => { const q = queueRef.current; const at = q.findIndex((x, i) => i > indexRef.current && x.auto); queueRef.current = at < 0 ? [...q, t] : [...q.slice(0, at), t, ...q.slice(at)]; // before the automatic suggestions
       setQueue(queueRef.current); setMessage(`Added “${t.title}” to queue`); ping('queue_add', { title: t.title, artist: t.artist }); },
    notify: (m) => setMessage(m),
    removeFromQueue: (i) => {
      const q = queueRef.current;
      if (i <= indexRef.current || i >= q.length) return;
      queueRef.current = q.filter((_, k) => k !== i);
      setQueue(queueRef.current);
    },
    moveQueue: (from, to) => {
      const old = queueRef.current, cur = indexRef.current;
      if (from <= cur || from >= old.length) return;
      to = Math.max(cur + 1, Math.min(old.length, to));
      if (to === from || to === from + 1) return;
      // a song dropped among the suggestions becomes a suggestion; dropped among your own songs, it becomes yours
      const auto = to < old.length ? !!old[to].auto : !!old[old.length - 1].auto;
      const q = old.slice();
      const [it] = q.splice(from, 1);
      q.splice(to > from ? to - 1 : to, 0, { ...it, auto: auto || undefined });
      const head = q.slice(0, cur + 1), tail = q.slice(cur + 1);
      queueRef.current = [...head, ...tail.filter((x) => !x.auto), ...tail.filter((x) => x.auto)];
      setQueue(queueRef.current);
    },
    playRadio: (t) => { failsRef.current = 0; queueRef.current = [t]; setQueue(queueRef.current); void playAt(0); void refill(); },
    playNext: (t) => { const q = queueRef.current, at = Math.min(q.length, indexRef.current + 1); queueRef.current = [...q.slice(0, at), t, ...q.slice(at)]; setQueue(queueRef.current); setMessage(`“${t.title}” will play next`); },
    togglePlay: () => (failsRef.current = 0, userPaused.current = playing, resumeRef.current) ? void playAt(indexRef.current, resumeRef.current.pos) : (ytModeRef.current ? yt.send({ t: playing ? 'pause' : 'play' }) : playing ? player.pause() : player.play()),
    seek: (s) => { if (resumeRef.current) setResume({ pos: s }); else if (ytModeRef.current) { seekYt(s); setYtS((p) => ({ ...p, pos: s })); } else void player.seekTo(s); },
    volume,
    setVolume: (v) => { const x = Math.max(0, Math.min(1, v)); player.volume = x; volRef.current = x; yt.send({ t: 'vol', v: x }); setVolumeState(x); },
    isFav: (t) => favs.some((f) => f.id === t.id),
    toggleFav,
    shuffle, repeat,
    toggleShuffle: () => setShuffle((v) => !v),
    cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    navReq,
    requestOpen: (kind, track, credit) => setNavReq({ kind, track, credit, n: Date.now() }),
    clearNav: () => setNavReq(null),
    lyricsOpen, setLyricsOpen, queueOpen, setQueueOpen, videoOn: videoOpen,
    // a song left from last time has one too, it only has to start first
    hasVideo: ytMode || (!!resume && !!queue[index]?.yt),
    showVideo: (on) => { if (on && resumeRef.current) void playAt(indexRef.current, resumeRef.current.pos); if (on) setLyricsOpen(false); setVideoOpen(on); },
  }), [refill, lyricsOpen, queueOpen, queue, index, between, playing, position, duration, shuffle, repeat, navReq, message, preview, favs, volume, playList, playAt, next, prev]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
