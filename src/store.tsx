import React, { createContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { hideVideo, revealVideo, setVideoOpen, useVideoOpen, useVideosOn, videoJumped, videoStarted } from './video';
import { AppState, DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import { API_BASE } from './config';
import { createAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Credit, Track, YTVideo, audioNow, findAudio, findMusicVideos, foundInstead, getReady, youtubeFind } from './api';
import { yt, YTEvent } from './yt';
import { isTV } from './tv';
import { onRefused, refused, tried } from './refused';
import { after, runDue } from './timers';
import { follow } from './position';
import { note } from './log';
import { pausedWhenAway, useLockScreen } from './lockscreen';
import * as Q from './queue';
import { track as ping } from './analytics';
import { extendListen, getHistory, loadHistory, recordListen, trackOf } from './stats';
import { loadTaste, recordSkip, setLiked, suggestSongs } from './taste';
import { loadDoc, localDoc, onMerged, saveDoc, saveLike, flushDocs } from './persist';
import { loadPlaylists } from './playlists';
import { beforeRestart, wasPlaying } from './restart';
import { shareSound } from './sound';


type Store = {
  queue: Track[];
  index: number;
  current: Track | null;
  /** looking up the song that was just picked */
  resolving: boolean;
  /** What the listener asked for. True from the press on, before the player has got there: a button never waits for it. */
  playing: boolean;
  /** asked to play, but nothing can be heard yet */
  busy: boolean;
  duration: number;
  message: string;
  /** true while the current track is only a 30-second preview */
  preview: boolean;
  favs: Track[];
  /** `made`: a row the app put together (see queue.ts) */
  playList: (list: Track[], i: number, made?: boolean) => void;
  enqueue: (t: Track) => void;
  /** Queue a song to play right after the current one. */
  playNext: (t: Track) => void;
  /** Drag-and-drop reorder: move the upcoming song at rom so it sits before the song at 	o (	o = queue length means the end). */
  moveQueue: (from: number, to: number) => void;
  /** Remove an upcoming song (by its index in the queue). */
  removeFromQueue: (i: number) => void;
  /** Puts other suggestions in place of those still to come; the songs the listener picked stay. Settles when that is done or has failed. */
  refreshQueue: () => Promise<unknown>;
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
  /** the current song is playing through YouTube, so it has a video to show, and videos are switched on */
  hasVideo: boolean;
  /** the video is on, here or on the device being controlled */
  videoOn: boolean;
  /** Shows or hides it there. */
  showVideo: (on: boolean) => void;
  volume: number;
  setVolume: (v: number) => void;
  toggleFav: (t: Track) => void;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setOrder: (shuffle: boolean, repeat: 'off' | 'all' | 'one') => void;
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

/** This device's own player, for the device sync only (connect.tsx). Everything else reads what is on screen, below. */
export const StoreContext = createContext<Store>(null as unknown as Store);
export type { Store };

/* ---------- Reading the player ----------
 * What is on screen, this device's player or another's, is kept outside React: a page names the values it shows and is only drawn
 * again when one of those changes. Otherwise every press would draw every list and cover on the page again before it showed.
 */
let snap: Store, owner: object | null = null;
const readers = new Set<() => void>();
const onChange = (f: () => void) => { readers.add(f); return () => { readers.delete(f); }; };
/** Makes `view` what is on screen. False until it is: only then may anything be drawn that reads it. */
export function usePublished(view: Store): boolean {
  const [me] = useState(() => ({}));
  useLayoutEffect(() => { snap = view; owner = me; readers.forEach((f) => f()); }, [view, me]);
  return useSyncExternalStore(onChange, () => owner === me, () => false);
}
/** The player as it is now, for something that is about to act on it. */
export const peek = () => snap;
/** One value. `pick` must return a plain value or something the store already holds, never a new object. */
export const usePick = <T,>(pick: (s: Store) => T): T => useSyncExternalStore(onChange, () => pick(snap), () => pick(snap));
const steady: Partial<Record<keyof Store, unknown>> = {};
/** What the store does, as functions that never change. */
const named = (k: keyof Store) => (typeof snap[k] !== 'function' ? snap[k]
  : (steady[k] ??= (...a: unknown[]) => (snap[k] as (...a: unknown[]) => unknown)(...a)));
const reader = <K extends keyof Store>(keys: K[]) => {
  let last: Pick<Store, K> | undefined;
  return () => (last && keys.every((k) => Object.is(last![k], named(k))) ? last : (last = Object.fromEntries(keys.map((k) => [k, named(k)])) as Pick<Store, K>));
};
/** The values named. Naming a function costs nothing. */
export function useStore<K extends keyof Store>(first: K, ...more: K[]): Pick<Store, K> {
  const [read] = useState(() => reader([first, ...more]));
  return useSyncExternalStore(onChange, read, read);
}
/** Whether this song is the one in the player, and whether it plays. */
export const useIsOn = (id: string) => usePick((s) => (s.current?.id !== id ? 0 : s.playing ? 2 : 1));
let likedIds = { of: null as Track[] | null, ids: new Set<string>() };
export const useLiked = (t: Track) => usePick((s) => {
  if (likedIds.of !== s.favs) likedIds = { of: s.favs, ids: new Set(s.favs.map((f) => f.id)) };
  return likedIds.ids.has(t.id);
});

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
type RemoteCommand = { action: 'next' | 'previous' | 'play' | 'pause' | 'like' | 'seek' | 'callStarted' | 'callEnded'; position?: number | null };
const onRemote = (p: typeof player, fn: (c: RemoteCommand) => void) => (p as any).addListener('remoteCommand', fn) as { remove: () => void };
/** `liked` draws the heart button, filled or not (APKs built before it was added ignore it). */
const lockMeta = (t: Track | undefined, favs: Track[]) => ({
  title: t?.title || 'Mujik', artist: t?.artist, albumTitle: t?.album, artworkUrl: t?.art || undefined,
  ...(t ? { liked: favs.some((f) => f.id === t.id) } : {}),
});
const SESSION = 'mujik.session';
/** Where to go on in the song's music video: at the same spot, unless that cut is over by then (the next song would start). */
const spotIn = (v: YTVideo, pos: number) => (v.secs && pos > v.secs - 15 ? 0 : pos);
const MAX_FAILS = 3;
const FINDING = 'Finding the next song…';
const STOPPED = 'Several songs wouldn’t play, so playback stopped. Pick a song to try again.';

const seekYt = (s: number, where = '') => { note(`moved to ${Math.round(s)} s${where}`); yt.send({ t: 'seek', s }); videoJumped(); };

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
  const videoAlts = useRef<YTVideo[]>([]); // other videos of the song, for when YouTube refuses to play one here
  const videoShown = useRef(false); // what is loaded is worth looking at: the music video, or a song that has only that
  const ytAltRef = useRef<string[]>([]); // fallback video ids for the current track
  const volRef = useRef(1);
  const userPaused = useRef(false); // the listener (not the system) paused the song
  // What the listener asked for: every button shows it from the press on, and the player catches up with it.
  const [want, setWantState] = useState(false);
  const wantRef = useRef(false), pressedAt = useRef(0);
  const setWant = useCallback((v: boolean) => { wantRef.current = v; setWantState(v); }, []);
  const resumes = useRef<number[]>([]); // times of recent automatic restarts
  const failsRef = useRef(0); // songs in a row that would not play; stops a broken player from racing through the queue
  const searchedRef = useRef<Track | null>(null); // the song already searched for another upload
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  /** true from the moment a song is picked until its audio has been found; the bar then shows the song's own length, not the previous audio's */
  const [resolving, setResolvingState] = useState(false);
  const resolvingRef = useRef(false);
  const setResolving = useCallback((v: boolean) => { resolvingRef.current = v; setResolvingState(v); }, []);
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
  const moved = useRef(0), lengthRef = useRef(0); // when it last got further, and how long it is (seconds)
  const startedAt = useRef(0); // Unix seconds when the current track began playing (ListenBrainz listened_at)

  useEffect(() => {
    // Must not claim the sound for itself: YouTube's player does, and the silent player losing it looks like a press on pause.
    shareSound('mixWithOthers');
    if (Platform.OS === 'android' && !isTV && Number(Platform.Version) >= 33) PermissionsAndroid.request('android.permission.POST_NOTIFICATIONS' as never).catch(() => {}); // lets the player notification show
    loadHistory();
    void loadTaste();
    void loadPlaylists();
    // the device's own copy at once, then the server's
    let answered = false;
    localDoc<Track[]>('favs').then((v) => { if (!answered && Array.isArray(v)) setFavs((now) => (now.length ? now : v)); }).catch(() => {});
    loadDoc<Track[]>('favs').then((v) => { answered = true; if (Array.isArray(v)) setFavs(v); });
    onMerged('favs', (v) => setFavs(v as Track[]));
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
  const waitAt = useRef(0); // since when a song that had begun stands still to load
  /** A browser may be waiting for a click, which is not a fault: if nothing is heard by then, the play button comes back. */
  const offerPlay = useCallback(() => {
    const song = curRef.current;
    unwatch.current();
    unwatch.current = after(8000, () => { if (!started.current && curRef.current === song) setWant(false); });
  }, [setWant]);
  const loadedId = useRef('');
  const loadYt = useCallback((id: string, start = 0) => {
    if (refused()) return;
    loadedId.current = id;
    const cmd = { t: 'load' as const, id, ...(start > 1 ? { start } : {}) };
    unwatch.current();
    started.current = false;
    waitAt.current = 0;
    yt.send(cmd);
    if (Platform.OS === 'web') return offerPlay();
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
  }, [offerPlay]);

  const resumeAfterCall = useRef(false);
  /** Does the server refuse to let this account play? Then it says so, and nothing starts. */
  const barred = useCallback((): boolean => {
    if (!refused()) return false;
    setMessage(refused());
    tried();
    return true;
  }, []);
  const playAt = useCallback(async function run(i: number, startAt = 0): Promise<void> {
    const q = queueRef.current;
    if (i < 0 || i >= q.length) return;
    if (barred()) return setWant(false);
    const t = q[i];
    const left = curRef.current, sec = posRef.current;
    if (left && scrobbled.current) extendListen(left.id, sec * 1000); // final play time of the track we're leaving
    // moved on to another song while this one was playing: the suggestions learn from it
    else if (left && left.id !== t.id && sec >= 3 && !resumeRef.current && Date.now() - moved.current < 60_000) void recordSkip(left, sec * 1000, lengthRef.current * 1000);
    // A song whose recording is known starts to load now, before anything is drawn.
    const known = audioNow(t);
    note(`play “${t.title}”, ${t.artist} (${t.id})${known ? '' : ', to be looked up'}`, true);
    resumeAfterCall.current = false;
    userPaused.current = false;
    pressedAt.current = Date.now();
    curRef.current = t;
    player.pause();
    if (known?.yt) { ytModeRef.current = true; yt.send({ t: 'vol', v: volRef.current }); loadYt(known.yt, startAt); }
    else { ytModeRef.current = false; unwatch.current(); yt.send({ t: 'stop' }); }
    ytPos.current = startAt;
    setResume(null);
    setWant(true);
    setResolving(!known);
    indexRef.current = i; setIndex(i);
    scrobbled.current = startAt >= Math.min((t.ms || Infinity) / 2000, 240); // goes on past its middle: counted when it got there
    searchedRef.current = null;
    posRef.current = 0;
    setYtMode(ytModeRef.current); setYtS({ playing: false, pos: startAt, dur: 0 });
    switching.current = 0;
    videoFor.current = ''; onVideo.current = videoShown.current = false; hideVideo();
    setPreview(false);
    if (!failsRef.current) setMessage(''); // otherwise it says which song was skipped
    try {
      const audio = known ?? await findAudio(t);
      if (indexRef.current !== i || curRef.current !== t) return;
      if (audio && userPaused.current) { // paused while it was being looked up: it waits at its start
        setResolving(false);
        setResume({ pos: startAt });
        return;
      }
      if (!audio) {
        ping('play_failed', { title: t.title, artist: t.artist }); note(`nothing to play for “${t.title}”, ${t.artist}`, true); note('no recording found');
        setResolving(false);
        if (++failsRef.current >= MAX_FAILS) { setWant(false); setMessage(STOPPED); return; }
        setMessage(`Couldn’t play “${t.title}” — skipping.`);
        posRef.current = 0; // not a song the listener skipped
        return void run(i + 1);
      }
      setPreview(!audio.full);
      startedAt.current = Math.floor(Date.now() / 1000);
      if (audio.yt) {
        ytAltRef.current = audio.ytAlt?.slice() || [];
        ytIdRef.current = audio.yt;
        if (!known) {
          ytModeRef.current = true; setYtMode(true);
          yt.send({ t: 'vol', v: volRef.current });
          loadYt(audio.yt, startAt);
        }
        setResolving(false);
        setMessage('');
        ping('play', { title: t.title, artist: t.artist, source: 'youtube', full: true });
        return;
      }
      setResolving(false);
      if (refused()) return setWant(false);
      player.replace(audio.url);
      player.play();
      started.current = true;
      note(`playing ${/^(blob|file):/.test(audio.url) ? 'a file on this device' : audio.full ? 'a stream' : 'a preview'}`);
      unwatch.current = after(15_000, () => { if (!player.playing && curRef.current === t) setWant(false); }); // it never came: offer the play button again
      if (startAt > 1) void player.seekTo(startAt);
      setMessage(audio.warn || '');
      ping('play', { title: t.title, artist: t.artist, source: 'stream', full: audio.full });
      if (Platform.OS !== 'web') try { player.setActiveForLockScreen(true, lockMeta(t, favsRef.current), LOCK_BUTTONS); } catch {}
    } catch (e: any) {
      if (__DEV__) console.warn('playAt', e);
      setResolving(false); setWant(false);
      setMessage(`Couldn’t play “${t.title}”.`);
    }
  }, [loadYt, setWant, barred]);

  const favsRef = useRef<Track[]>([]);
  useEffect(() => { favsRef.current = favs; setLiked(favs); }, [favs]);
  const toggleFav = useCallback((t: Track) => {
    const all = favsRef.current, liked = all.some((f) => f.id === t.id);
    const nf = liked ? all.filter((f) => f.id !== t.id) : [...all, t];
    favsRef.current = nf; // a second press may come before the next render
    setFavs(nf); saveLike(t, !liked);
    ping(liked ? 'unlike' : 'like', { title: t.title, artist: t.artist });
  }, []);
  const refilling = useRef<Promise<number> | null>(null);
  /** Append songs the listener is likely to want next (see taste.ts). Returns how many were added. */
  const refill = useCallback((): Promise<number> => {
    if (refilling.current) return refilling.current;
    const seed = queueRef.current[indexRef.current];
    if (!seed) return Promise.resolve(0);
    const exclude = new Set([...queueRef.current.map((t) => t.id), ...getHistory().slice(0, 30).map((l) => l.id)]);
    const p = suggestSongs(seed, exclude)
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
  const dropped = useRef(new Set<string>()); // suggestions that were replaced: they do not come straight back
  const refreshQueue = useCallback(async () => {
    await refilling.current;
    const seed = queueRef.current[indexRef.current];
    if (!seed) return;
    const coming = (own: boolean) => queueRef.current.filter((t, i) => i > indexRef.current && !t.auto === own);
    coming(false).forEach((t) => dropped.current.add(t.id));
    const find = () => suggestSongs(seed, new Set([...queueRef.current.map((t) => t.id), ...getHistory().slice(0, 30).map((l) => l.id), ...dropped.current])).catch(() => [] as Track[]);
    const p = find().then(async (list) => {
      if (!list.length && dropped.current.size) { dropped.current = new Set(); list = await find(); } // all of them were shown once
      const q = queueRef.current, at = indexRef.current;
      if (!q.includes(seed)) return 0; // something else is playing by now
      const keep = q.filter((t, i) => i <= at || !t.auto), have = new Set(keep.map((t) => t.id));
      const fresh = list.filter((t) => !have.has(t.id));
      if (!fresh.length) { setMessage('No other suggestions right now. Try again in a moment.'); return 0; }
      if (coming(true).length) setMessage('New suggestions after your own songs');
      queueRef.current = [...keep, ...fresh];
      setQueue(queueRef.current);
      return fresh.length;
    }).finally(() => { refilling.current = null; });
    refilling.current = p;
    await p;
  }, []);
  const playList = useCallback((list: Track[], i: number, made?: boolean) => {
    if (barred()) return;
    failsRef.current = 0;
    if (list !== queueRef.current) { queueRef.current = Q.start(list, i, made); setQueue(queueRef.current); } // else a song further on in the same queue
    playAt(i);
  }, [playAt, barred]);

  const drawn = useRef<{ after: number; i: number; t: Track } | null>(null); // the song shuffle has picked to come next
  /** Which song comes after this one; -1 when the queue ends here. */
  const upNext = useCallback((): number => {
    const q = queueRef.current, i = indexRef.current;
    if (shuffleRef.current && q.length > 1) {
      if (drawn.current?.after !== i || q[drawn.current.i] !== drawn.current.t) {
        let j = i;
        while (j === i) j = Math.floor(Math.random() * q.length);
        drawn.current = { after: i, i: j, t: q[j] };
      }
      return drawn.current.i;
    }
    return i + 1 < q.length ? i + 1 : repeatRef.current === 'all' && q.length ? 0 : -1;
  }, []);
  const seeking = useRef<Track | null>(null); // the last song of the queue, while what comes after it is looked for
  const next = useCallback(() => {
    if (!queueRef.current.length) return;
    if (barred()) return setWant(false);
    const i = upNext();
    if (i >= 0) return void playAt(i);
    // autoplay: keep the music going
    const last = queueRef.current[indexRef.current];
    if (!last || seeking.current === last) return;
    seeking.current = last;
    setMessage(FINDING);
    void (async () => {
      const here = () => queueRef.current[indexRef.current] === last, more = () => queueRef.current.length > indexRef.current + 1;
      const find = () => Promise.race([refill(), new Promise<number>((r) => { after(6000, () => r(0)); })]);
      if (!(await find()) && here() && !more()) await find();
      if (here() && !more()) { // no suggestions: something they like, or played before
        const lately = new Set(getHistory().slice(0, 15).map((l) => l.id)), seen = new Set(queueRef.current.map((t) => t.id));
        const pool = [...favsRef.current, ...getHistory().slice(0, 300).map(trackOf)].filter((t) => !lately.has(t.id) && !seen.has(t.id) && !!seen.add(t.id));
        const some = Array.from({ length: Math.min(10, pool.length) }, () => ({ ...pool.splice(Math.floor(Math.random() * pool.length), 1)[0], auto: true }));
        if (some.length) { queueRef.current = [...queueRef.current, ...some]; setQueue(queueRef.current); }
      }
      if (seeking.current === last) seeking.current = null;
      if (!here()) return;
      if (more()) { setMessage((m) => (m === FINDING ? '' : m)); void playAt(indexRef.current + 1); return; }
      setMessage('No more songs found. Search for something to play next.');
      if (!started.current) setWant(false);
    })();
  }, [playAt, refill, upNext, setWant, barred]);
  /** When a track ends: repeat-one replays it, otherwise advance. */
  const onEnded = useCallback(() => {
    // credit the whole track to the history before anything moves on (the queue may stop here)
    if (scrobbled.current && curRef.current) extendListen(curRef.current.id, posRef.current * 1000);
    if (repeatRef.current === 'one') { playAt(indexRef.current); return; }
    started.current = false; // over: it does not play on while the next one is looked for
    setYtS((p) => ({ ...p, playing: false }));
    next();
  }, [playAt, next]);
  const prev = useCallback(() => {
    if (ytModeRef.current) {
      if (ytPos.current > 3 || indexRef.current <= 0) seekYt(0);
      else playAt(indexRef.current - 1);
    } else if (player.currentTime > 3 || indexRef.current <= 0) player.seekTo(0);
    else playAt(indexRef.current - 1);
  }, [playAt]);

  /** Play or pause: shown at once, and done as soon as the player can. */
  const press = useCallback((on: boolean) => {
    if (on && barred()) on = false;
    pressedAt.current = Date.now();
    resumeAfterCall.current = false;
    userPaused.current = !on;
    if (!on && waitAt.current) { unwatch.current(); waitAt.current = 0; }
    setWant(on);
    if (ytModeRef.current) yt.send({ t: on ? 'play' : 'pause' });
    else if (!resolvingRef.current) { if (on) player.play(); else player.pause(); }
  }, [setWant, barred]);
  // Refused while it plays: it stops, and says why.
  useEffect(() => onRefused(() => {
    if (!refused() || !wantRef.current || resumeRef.current) return;
    press(false);
    setMessage(refused());
  }), [press]);

  useEffect(() => {
    // Paused by the phone, not the listener: at most 3 automatic restarts a minute.
    const allowResume = () => {
      if (refused() || !pausedWhenAway || AppState.currentState === 'active') return false;
      const now = Date.now();
      resumes.current = resumes.current.filter((t) => now - t < 60_000);
      return resumes.current.length < 3 && resumes.current.push(now) > 0;
    };
    yt.onEvent = (e: YTEvent) => {
      runDue(); // the silent player may be stuck; the song's own reports keep the timers going too
      if (!ytModeRef.current) return;
      if (e.playing && refused()) { yt.send({ t: 'pause' }); return setWant(false); }
      // Asked for, not begun yet: this is about the song before it, which YouTube also reports as paused when another one is loaded.
      if (!started.current && !e.gone && e.error === undefined && !e.playing) {
        // with a length it is the new one, stopped by Android before it could begin
        if (e.playing === false && !e.ended && e.dur && !userPaused.current && allowResume()) yt.send({ t: 'play' });
        return;
      }
      if (e.wait) {
        if (waitAt.current || userPaused.current) return;
        waitAt.current = Date.now();
        unwatch.current();
        unwatch.current = after(12_000, () => {
          if (!waitAt.current || userPaused.current || !wantRef.current || !ytModeRef.current) return;
          note('buffering for 12 seconds, reloading at the last position');
          loadYt(loadedId.current, ytPos.current);
        });
        return;
      }
      if (e.gone) {
        const pos = ytPos.current;
        switching.current = 0;
        onVideo.current = videoShown.current = false; videoFor.current = ''; setVideoOpen(false); hideVideo();
        yt.send({ t: 'vol', v: volRef.current });
        if (userPaused.current) { // carry on from here once play is pressed
          unwatch.current();
          setYtS((p) => ({ ...p, playing: false }));
          setWant(false);
          setResume({ pos });
        } else loadYt(ytIdRef.current, pos);
        return;
      }
      const first = !started.current;
      if (e.playing) started.current = true;
      if (first && e.start) note(`sound after ${Date.now() - pressedAt.current} ms (YouTube)`);
      if (e.start && waitAt.current && Date.now() - waitAt.current > 300) note(`stood still for ${Date.now() - waitAt.current} ms to load, at ${Math.round(e.pos ?? 0)} s`);
      if (e.playing !== undefined || e.pos !== undefined) waitAt.current = 0;
      if (e.error !== undefined) note(`player error ${e.error} for video ${ytIdRef.current}`, true);
      if (e.playing === false && !e.ended && !userPaused.current) note('paused, but not by the listener');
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
      if (e.playing === false && !e.ended && e.error === undefined && !userPaused.current && allowResume()) {
        yt.send({ t: 'play' }); // straight away: Android holds back JS timers while the screen is locked
        if (Platform.OS === 'web') { started.current = false; setYtS((p) => ({ ...p, playing: false })); offerPlay(); } // it may not be allowed to
        return;
      }
      if (e.playing !== undefined && !e.ended && e.error === undefined) {
        // Right after a press, a report that says otherwise is older than the press.
        const late = e.playing !== wantRef.current && (Date.now() - pressedAt.current < 1500 || (first && userPaused.current));
        if (!late) setWant(e.playing);
        else if (e.start) yt.send({ t: 'pause' }); // it was paused before it had begun
      }
      if (e.error !== undefined) {
        if (onVideo.current) {
          const other = videoAlts.current.shift();
          if (other) { switching.current = Date.now(); loadYt(other.id, spotIn(other, ytPos.current)); return; }
          onVideo.current = videoShown.current = false; setVideoOpen(false); // back to the audio upload
          setMessage('YouTube doesn’t allow this video to play here.'); setTimeout(() => setMessage(''), 4000);
        }
        const alt = ytAltRef.current.shift();
        if (alt) { loadYt(alt); return; } // e.g. embedding disabled: try the next match
        const i = indexRef.current, t = queueRef.current[i];
        const giveUp = () => {
          if (++failsRef.current >= MAX_FAILS) { setWant(false); setMessage(STOPPED); return; }
          setMessage('Couldn’t play this song — skipping.');
          posRef.current = 0; // not a song the listener skipped
          playAt(i + 1);
        };
        // Most songs come with a single upload: before giving up on one, search once for others of the same song.
        if (!t || searchedRef.current === t) return giveUp();
        searchedRef.current = t;
        setMessage('Trying another version…');
        const tried = new Set([t.yt, ytIdRef.current, ...(audioNow(t)?.ytAlt ?? [])]);
        void youtubeFind(t, true).catch(() => [] as string[]).then((ids) => {
          if (indexRef.current !== i || queueRef.current[i] !== t) return;
          const [other, ...rest] = ids.filter((id) => !tried.has(id));
          if (!other) return giveUp();
          ytAltRef.current = rest;
          setMessage('');
          foundInstead(t, [other, ...rest]);
          loadYt(other);
        });
        return;
      }
      if (e.ended) { onEnded(); return; }
      setYtS((p) => ({ playing: e.playing ?? p.playing, pos: e.pos ?? p.pos, dur: e.dur ?? p.dur }));
    };
    return () => { yt.onEvent = () => {}; };
  }, [playAt, onEnded, loadYt, offerPlay, setWant]);

  const trackSecs = (queue[index]?.ms || 0) / 1000;
  const ownAt = useRef(0), lockOn = useRef(false);
  const wanted = useRef(false); // what the app itself last asked the silent player to do
  const swapping = useRef(false); // while it loads another file, what it reports means nothing
  const seen = useRef({ pos: 0, at: 0 }), syncedAt = useRef(0); // its position, to tell a lock-screen seek from drift
  const ours = useRef(false); // the app is moving it to where the song is
  // The silent file is as long as the song, so the lock screen shows the real length and its seek bar moves and works.
  const silentFor = useRef(0);
  const songSecs = ytMode ? Math.ceil(ytS.dur || trackSecs) : 0;
  useEffect(() => {
    if (!keepAlive || !songSecs || !ytS.playing || silentFor.current === songSecs) return;
    silentFor.current = songSecs;
    swapping.current = true;
    ownAt.current = syncedAt.current = Date.now();
    ours.current = true;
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
  const between = resolving || (ytMode && !ytS.playing && ytS.pos === 0 && want);
  useEffect(() => {
    if (!keepAlive) return;
    ownAt.current = Date.now();
    if (between) {
      try {
        wanted.current = true;
        swapping.current = true;
        silentFor.current = 0;
        shareSound('mixWithOthers'); // see above
        loopSilence();
        if (lockOn.current) keepAlive.updateLockScreenMetadata(lockMeta(queueRef.current[indexRef.current], favsRef.current)); // show the next song at once
      } catch {}
      return;
    }
    shareSound(ytMode || resumeRef.current || !queueRef.current.length ? 'mixWithOthers' : 'doNotMix');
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
        const now = Date.now(), since = heard.current ? now - seen.current.at : 0;
        const jumped = Math.abs(st.currentTime - seen.current.pos - since / 1000) > 2.5, apart = Math.abs(st.currentTime - ytPos.current) > 3;
        // It reports twice a second. After a gap the app was busy (the phone being unlocked, another app opening) or this file had to
        // load: where it is by then says nothing about the seek bar, and following it would pull the song back.
        const late = since > 1500, own = ours.current;
        if (late) note(`nothing heard from the player for ${(since / 1000).toFixed(1)} s`);
        seen.current = { pos: st.currentTime, at: now };
        if (!apart) ours.current = false;
        if (now - syncedAt.current > 1500) {
          if (jumped && !late && !own) { // moved with the lock screen's seek bar
            syncedAt.current = now;
            ytPos.current = st.currentTime;
            seekYt(st.currentTime, ' on the lock screen');
          } else if (apart) { // the song was moved in the app, or buffered
            syncedAt.current = now;
            ours.current = true;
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
      press(st.playing);
    });
    return () => sub.remove();
  }, [press]);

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
      if (c.action === 'callStarted') {
        if (wantRef.current && !userPaused.current && !resumeRef.current) {
          press(false);
          resumeAfterCall.current = true;
        }
        return;
      }
      if (c.action === 'callEnded') {
        if (resumeAfterCall.current) press(true);
        return;
      }
      skip(c);
      if (c.action === 'play' && resumeRef.current) return void playAt(indexRef.current, resumeRef.current.pos); // left over from before a restart
      if (!ytModeRef.current || resumeRef.current) return;
      if (c.action === 'seek' && typeof c.position === 'number' && silentFor.current) {
        const pos = Math.max(0, c.position);
        syncedAt.current = Date.now() + 3000; // time for the song to get there; until then its old position must not pull the bar back
        seen.current = { pos, at: Date.now() };
        ytPos.current = pos;
        seekYt(pos, ' on the lock screen');
        setYtS((p) => ({ ...p, pos }));
      } else if (c.action === 'play' || c.action === 'pause') {
        const on = c.action === 'play';
        wanted.current = on;
        press(on);
      }
    }));
    // After a restart there are no lock screen controls until something plays, so the Play key only reaches the open app.
    subs.push(DeviceEventEmitter.addListener('onHWKeyEvent', (e: { eventType: string; eventKeyAction: number }) => {
      if (e.eventKeyAction === 0 && (e.eventType === 'play' || e.eventType === 'playPause') && resumeRef.current) void playAt(indexRef.current, resumeRef.current.pos);
    }));
    return () => subs.forEach((s) => s.remove());
  }, [next, prev, toggleFav, playAt, press]);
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
  const videosOn = useVideosOn();
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (videosOn && ytMode && ytS.playing && t) void findMusicVideos(t).catch(() => {});
  }, [videosOn, ytMode, ytS.playing, curId]);

  // While the video is on screen, swap the audio upload (just the cover art) for the official music video.
  const videoOpen = useVideoOpen();
  // Closing the video goes back to the audio upload: the video is a different cut, so lyrics timing would not match it.
  videoWanted.current = videoOpen;
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (!ytMode || !ytS.playing || !t) return;
    const load = (id: string, from = ytPos.current) => {
      switching.current = Date.now();
      setYtS((p) => ({ ...p, dur: 0 })); // the other cut has its own length
      loadYt(id, from);
    };
    if (!videoOpen) {
      videoFor.current = '';
      videoShown.current = false; hideVideo();
      if (onVideo.current) { onVideo.current = false; load(ytIdRef.current); }
      return;
    }
    if (videoFor.current === t.id) return;
    videoFor.current = t.id;
    void findMusicVideos(t).catch(() => null).then((found) => {
      if (queueRef.current[indexRef.current] !== t || !ytModeRef.current || !videoWanted.current) return;
      const [video, ...others] = found || [];
      if (!video) {
        setVideoOpen(false);
        setMessage(found ? 'No music video found for this song.' : 'Couldn’t reach YouTube for the video. Try again in a moment.');
        setTimeout(() => setMessage(''), 4000);
        return;
      }
      videoAlts.current = others;
      videoShown.current = true;
      if (video.id === ytIdRef.current) { revealVideo(); return; }
      ytAltRef.current = [ytIdRef.current, ...ytAltRef.current]; // if the video refuses to embed, go back to the audio
      onVideo.current = true;
      load(video.id, spotIn(video, ytPos.current));
    });
  }, [videoOpen, ytMode, ytS.playing, curId, loadYt]);

  const position = resume ? resume.pos : resolving ? 0 : ytMode ? ytS.pos : status.currentTime;
  // until the player reports the real length, show the song's own: never the length of the previous audio (e.g. a 30 s preview)
  const duration = resume || resolving ? trackSecs : ytMode ? ytS.dur || trackSecs : status.duration;
  const sounding = resume || resolving ? false : ytMode ? ytS.playing : status.playing; // it can be heard
  const playing = want && !resume;
  const seek = useCallback((s: number) => {
    if (resumeRef.current) setResume({ pos: s }); else if (ytModeRef.current) { seekYt(s); setYtS((p) => ({ ...p, pos: s })); } else void player.seekTo(s);
  }, []);
  useLockScreen({ track: queue[index] ?? null, on: playing, sounding, pos: position, dur: duration || trackSecs }, {
    press: (on) => {
      failsRef.current = 0;
      if (resumeRef.current) { if (on) void playAt(indexRef.current, resumeRef.current.pos); return; }
      if (!curRef.current) return;
      press(on);
    },
    next, prev, seek,
  });
  // A stream or a preview: the system may pause it, and it stops at its end. Waiting for more of it is neither.
  useEffect(() => { if (!ytModeRef.current && !resolvingRef.current && (status.playing || !status.isBuffering) && Date.now() - pressedAt.current > 1500) setWant(status.playing); }, [status.playing, status.isBuffering, setWant]);
  useLayoutEffect(() => { follow(resolving ? ytS.pos : position, sounding); }, [resolving, ytS.pos, position, sounding]); // while it loads: where it will start
  useEffect(() => () => follow(0, false), []);

  // auto-advance + scrobble at the halfway point (ListenBrainz rule: half the track or 4 minutes)
  useEffect(() => {
    if (status.didJustFinish) onEnded();
  }, [status.didJustFinish, onEnded]);
  useEffect(() => {
    const t = queueRef.current[indexRef.current];
    if (position > posRef.current) { posRef.current = position; moved.current = Date.now(); }
    lengthRef.current = duration;
    if (sounding && !scrobbled.current && t && duration > 0 && position >= Math.min(duration / 2, 240)) {
      scrobbled.current = true;
      recordListen(t, startedAt.current, position * 1000).catch(() => {}); // local stats
      ping('listen', { title: t.title, artist: t.artist, seconds: Math.round(position) });
    }
  }, [position, duration, sounding]);

  // Have the next song's recording, words and cover at hand by the time it is wanted.
  useEffect(() => {
    if (!sounding) return;
    return after(1500, () => { const t = queueRef.current[upNext()]; if (t) getReady(t); });
  }, [sounding, index, queue, shuffle, repeat, upNext]);

  // Keep a few suggestions queued after the current song.
  useEffect(() => {
    if (index >= 0 && queue.length - index - 1 < 6) void refill();
  }, [index, queue.length, refill]);

  // A message has been read after a few seconds.
  useEffect(() => (message ? after(message === STOPPED || message === FINDING ? 12_000 : 5000, () => setMessage('')) : undefined), [message]);

  // Remember the queue and spot so a refresh or crash can pick up where it left off.
  const lastSave = useRef(0);
  const save = useCallback(() => {
    const q = queueRef.current, i = indexRef.current;
    if (!q.length || i < 0) return;
    lastSave.current = Date.now();
    const pos = resumeRef.current ? resumeRef.current.pos : posRef.current;
    saveDoc('session', { queue: q.slice(0, 200), index: i, pos, volume: volRef.current, shuffle: shuffleRef.current, repeat: repeatRef.current, at: Date.now() });
  }, []);
  /** Page closing: save the spot and send everything that is still waiting. */
  const saveNow = useCallback(() => { save(); void flushDocs(); }, [save]);
  useEffect(() => { save(); }, [queue, index, shuffle, repeat, volume, save]);
  // The app restarts into an update: the song goes on where it was.
  useEffect(() => { beforeRestart(() => { save(); return { playing: wantRef.current && !resumeRef.current }; }); }, [save]);
  const looked = useRef(false);
  useEffect(() => {
    if (!resume || looked.current) return;
    looked.current = true;
    void wasPlaying().then((yes) => { if (yes && resumeRef.current) void playAt(indexRef.current, resumeRef.current.pos); });
  }, [resume, playAt]);
  useEffect(() => { if (sounding && Date.now() - lastSave.current > 3000) save(); }, [position, sounding, save]);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('beforeunload', saveNow); window.addEventListener('pagehide', saveNow);
    return () => { window.removeEventListener('beforeunload', saveNow); window.removeEventListener('pagehide', saveNow); };
  }, [saveNow]);

  const value = useMemo<Store>(() => ({
    queue, index, resolving: between, current: queue[index] ?? null,
    playing, busy: playing && !sounding, duration,
    message, preview, favs,
    playList, next, prev,
    adopt: (ss) => {
      if (!ss.queue?.[ss.index] || barred()) return;
      queueRef.current = ss.queue.slice(); setQueue(queueRef.current);
      setShuffle(!!ss.shuffle); setRepeat(ss.repeat || 'off');
      void playAt(ss.index, ss.pos);
    },
    pause: () => { if (!resumeRef.current) press(false); },
    reloadFavs: () => { void loadDoc<Track[]>('favs').then((v) => Array.isArray(v) && setFavs(v)); },
    enqueue: (t) => { queueRef.current = Q.add(queueRef.current, indexRef.current, t);
       setQueue(queueRef.current); setMessage(`Added “${t.title}” to queue`); ping('queue_add', { title: t.title, artist: t.artist }); },
    notify: (m) => setMessage(m),
    refreshQueue,
    removeFromQueue: (i) => { queueRef.current = Q.remove(queueRef.current, indexRef.current, i); setQueue(queueRef.current); },
    moveQueue: (from, to) => { queueRef.current = Q.move(queueRef.current, indexRef.current, from, to); setQueue(queueRef.current); },
    playRadio: (t) => { if (barred()) return; failsRef.current = 0; queueRef.current = [t]; setQueue(queueRef.current); void playAt(0); void refill(); },
    playNext: (t) => { queueRef.current = Q.addNext(queueRef.current, indexRef.current, t); setQueue(queueRef.current); setMessage(`“${t.title}” will play next`); },
    togglePlay: () => { failsRef.current = 0; if (resumeRef.current) void playAt(indexRef.current, resumeRef.current.pos); else if (curRef.current) press(!wantRef.current); },
    seek,
    volume,
    setVolume: (v) => { const x = Math.max(0, Math.min(1, v)); player.volume = x; volRef.current = x; yt.send({ t: 'vol', v: x }); setVolumeState(x); },
    toggleFav,
    shuffle, repeat,
    toggleShuffle: () => setShuffle((v) => !v),
    cycleRepeat: () => setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off')),
    setOrder: (sh, rep) => { setShuffle(sh); setRepeat(rep); },
    navReq,
    requestOpen: (kind, track, credit) => setNavReq({ kind, track, credit, n: Date.now() }),
    clearNav: () => setNavReq(null),
    lyricsOpen, setLyricsOpen, queueOpen, setQueueOpen, videoOn: videoOpen,
    // a song left from last time has one too, it only has to start first
    hasVideo: videosOn && (ytMode || (!!resume && !!queue[index]?.yt)),
    showVideo: (on) => { if (on && resumeRef.current) void playAt(indexRef.current, resumeRef.current.pos); if (on) setLyricsOpen(false); setVideoOpen(on); },
  }), [barred, refill, refreshQueue, lyricsOpen, queueOpen, queue, index, between, playing, sounding, duration, shuffle, repeat, navReq, message, preview, favs, volume, playList, playAt, next, prev, seek, press, toggleFav, videoOpen, videosOn, ytMode, resume]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
