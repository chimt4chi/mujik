/**
 * Cross-device playback, like Spotify Connect: one device at a time plays, every other signed-in device shows that song and its queue
 * in its own player and controls them, and playback can be moved between them.
 *
 * Each device reports what it plays to /api/me/devices and gets the others' news and the commands for it in return. While somebody
 * is controlling another device, both keep that request open so news arrives at once; otherwise they ask every few seconds. What a
 * press will do is shown right away, and corrected by what the other device reports.
 */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Icon } from './icon';
import type { Track } from './api';
import { attentive, onReturn, onScreen, touched } from './attention';
import { authFetch } from './auth';
import { hasPending } from './persist';
import { reloadPlaylists } from './playlists';
import { played, shown } from './position';
import * as Q from './queue';
import { StoreContext, usePublished, type Store } from './store';
import { onTried, refused, setRefused, tried } from './refused';
import { press } from './shortcuts';
import { after } from './timers';
import { isTV } from './tv';
import { Art, C, IconBtn } from './ui';
import { useVideosOn } from './video';

type Repeat = 'off' | 'all' | 'one';
type Playing = {
  title: string; artist: string; art?: string; playing: boolean; track?: Track; pos?: number; dur?: number;
  /** whether its video is on; missing when it has none */
  video?: boolean;
  /** a song was picked and is about to start */
  busy?: boolean;
  /** the version of its queue, and where in it the song is */
  qv?: string; i?: number; shuffle?: boolean; repeat?: Repeat;
  /** somebody is using it to control another device */
  watch?: boolean;
  /** goes up with every change the others should hear of at once */
  n?: number;
  /** the last command it carried out */
  did?: number;
};
type Device = { id: string; name: string; state: Playing | null; /** how old the state was when it came in, and when that was */ age: number; got: number };
type Handover = { queue: Track[]; index: number; pos: number; shuffle: boolean; repeat: Repeat };
type Command =
  | { type: 'toggle' | 'next' | 'prev' | 'pause' } | { type: 'seek'; s: number } | ({ type: 'transfer' } & Handover) | { type: 'handoff'; to: string } | { type: 'video'; on: boolean }
  // to a device that shares its queue; places in it go with the song's id, in case the queue changed meanwhile
  | { type: 'jump' | 'remove'; i: number; id: string } | { type: 'move'; i: number; id: string; to: number } | { type: 'add'; t: Track; next: boolean } | { type: 'radio'; t: Track }
  | { type: 'refresh' } | { type: 'order'; shuffle: boolean; repeat: Repeat };
/** What is shown of a device: its state, or what a command will make of it. */
type Shown = Playing & { queue?: Track[] };
type Expected = { id: string; patch: Partial<Shown>; at: number; /** the command's number, once the server has given it one */ cmd?: number };

/** How much of the queue is shared: so many songs, from a round number of songs before the current one, so that it seldom changes. */
const SHARE = 250, ROUND = 50;
const EXPECT_FOR = 5000;
const OPENED = Date.now();

type Connect = { devices: Device[]; remote: Device | null; send: (to: string, cmd: Command) => void; playOn: (to: string) => void; playHere: () => void; setOpen: (v: boolean) => void };
const Ctx = createContext<Connect>({ devices: [], remote: null, send: () => {}, playOn: () => {}, playHere: () => {}, setOpen: () => {} });

export const useConnect = () => useContext(Ctx);
export const deviceName = () => {
  if (isTV) return 'TV';
  if (Platform.OS !== 'web') return Platform.OS === 'ios' ? 'iPhone' : 'Android phone';
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'computer';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${browser} on ${os}`;
};

/** One id per installation; on the web, one per tab, so two tabs count as two devices. */
async function deviceId(): Promise<string> {
  const fresh = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  if (Platform.OS === 'web') {
    let id = sessionStorage.getItem('mujik.device');
    if (!id) sessionStorage.setItem('mujik.device', (id = fresh()));
    return id;
  }
  let id = await AsyncStorage.getItem('mujik.device');
  if (!id) await AsyncStorage.setItem('mujik.device', (id = fresh()));
  return id;
}

/** What makes a device play. */
const STARTS = ['toggle', 'next', 'prev', 'transfer', 'handoff', 'jump', 'radio'];
const post = (path: string, body: unknown, signal?: AbortSignal) => authFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
const ids = (q?: Track[]) => (q || []).map((t) => t.id).join();
const posOf = (d: Device) => (d.state?.pos || 0) + (d.state?.playing && !d.state.busy ? (Date.now() - d.got + d.age) / 1000 : 0);

export function ConnectProvider({ children }: { children: React.ReactNode }) {
  const store = useContext(StoreContext);
  const [reported, setReported] = useState<Device[]>([]); // as the devices said
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(''); // the other device that has the music, if it is not this one
  const [expected, setExpected] = useState<Expected | null>(null);
  const [queues, setQueues] = useState<Record<string, { v: string; tracks: Track[] }>>({}); // the others' queues

  // What a command will do is shown until the device reports it.
  const devices = useMemo<Device[]>(() => reported.map((d) => {
    if (expected?.id !== d.id) return d;
    const p = expected.patch, base: Playing = d.state ?? { title: '', artist: '', playing: false };
    const state = { ...base, ...p, ...(p.track ? { title: p.track.title, artist: p.track.artist, art: p.track.art, dur: (p.track.ms || 0) / 1000 } : {}) };
    // the position goes on from the press, unless the press left it alone
    return p.pos !== undefined ? { ...d, state, age: 0, got: expected.at } : p.playing === undefined ? { ...d, state } : { ...d, state: { ...state, pos: posOf(d) }, age: 0, got: expected.at };
  }), [reported, expected]);
  // the device whose song this one shows: never while this one is playing or about to
  const remote = store.playing || store.resolving ? null
    : devices.find((d) => d.id === active && d.state?.track) || (!store.current ? devices.find((d) => d.state?.track) : undefined) || null;
  const theirs = useMemo<{ queue: Track[]; index: number } | null>(() => {
    const st = remote?.state as Shown | null | undefined, q = remote && queues[remote.id];
    if (!st?.track || st.i === undefined) return null;
    const list = st.queue ?? (q && q.v === st.qv ? q.tracks : null);
    return list?.[st.i] ? { queue: list, index: st.i } : null;
  }, [remote, queues]);

  const ref = useRef({ store, open, devices, reported, remote, theirs, queues, expected });
  useLayoutEffect(() => { ref.current = { store, open, devices, reported, remote, theirs, queues, expected }; });
  const myId = useRef('');
  const versions = useRef<Record<string, number>>({});
  const poll = useRef<() => void>(() => {});
  const resting = useRef(false); // between two requests
  const expect = useCallback((id: string, patch: Partial<Shown>) => {
    setExpected((e) => ({ id, patch: e?.id === id ? { ...e.patch, ...patch } : patch, at: Date.now() }));
  }, []);
  // A device that never does it shows what it really plays again.
  useEffect(() => {
    if (!expected) return;
    const t = setTimeout(() => setExpected((e) => (e === expected ? null : e)), EXPECT_FOR);
    return () => clearTimeout(t);
  }, [expected]);

  /* ---------- What this device tells the others ---------- */
  const mine = useRef({ n: OPENED, queue: null as Track[] | null, base: 0, v: '', sent: '', pos: 0, at: 0, playing: false });
  const news = useCallback(() => { mine.current.n++; poll.current(); }, []);
  const share = () => {
    const s = ref.current.store, m = mine.current;
    const base = Math.max(0, Math.floor(s.index / ROUND) * ROUND - ROUND);
    if (m.queue !== s.queue || m.base !== base) { m.queue = s.queue; m.base = base; m.v = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
    return m;
  };

  /* ---------- Commands ---------- */
  const line = useRef(Promise.resolve()); // one after the other, so that they arrive in the order they were given
  const send = useCallback((to: string, cmd: Command) => {
    touched();
    if (refused() && STARTS.includes(cmd.type)) {
      ref.current.store.notify(refused());
      tried();
      after(0, () => setExpected(null)); // once the caller has shown what it expected
      return;
    }
    const d = ref.current.devices.find((x) => x.id === to), st = d?.state;
    if (d && st && cmd.type === 'toggle') expect(to, { playing: !(st.playing || st.busy), busy: false, pos: posOf(d) });
    else if (d && st && cmd.type === 'pause') expect(to, { playing: false, busy: false, pos: posOf(d) });
    else if (st && cmd.type === 'seek') expect(to, { pos: cmd.s });
    else if (st && cmd.type === 'video') expect(to, { video: cmd.on });
    else if (cmd.type === 'transfer') expect(to, { track: cmd.queue[cmd.index], playing: true, busy: true, pos: cmd.pos, queue: cmd.queue, i: cmd.index, shuffle: cmd.shuffle, repeat: cmd.repeat });
    line.current = line.current.then(async () => {
      try {
        const r = await post('/api/me/command', { to, cmd });
        const id = r.ok ? (await r.json()).id : undefined;
        if (!r.ok) throw new Error();
        if (id) setExpected((e) => (e?.id === to ? { ...e, cmd: id } : e));
        if (resting.current) poll.current(); // what comes of it should be seen here right away
      } catch { setExpected(null); ref.current.store.notify('Couldn’t reach that device.'); }
    });
  }, [expect]);

  /** Moves the music to another device, from here or from the one that has it. */
  const playOn = useCallback((to: string) => {
    const { store: s, remote: r, theirs: q } = ref.current;
    if (r) {
      if (r.id === to) return;
      if (q) { // straight there; its owner only has to stop
        send(to, { type: 'transfer', queue: q.queue.slice(q.index, q.index + 100), index: 0, pos: posOf(r), shuffle: !!r.state!.shuffle, repeat: r.state!.repeat ?? 'off' });
        send(r.id, { type: 'pause' });
        expect(to, {});
      } else send(r.id, { type: 'handoff', to });
    } else {
      if (!s.current) return;
      send(to, { type: 'transfer', queue: s.queue.slice(s.index, s.index + 100), index: 0, pos: played.get(), shuffle: s.shuffle, repeat: s.repeat });
      s.pause();
    }
    setActive(to);
  }, [send, expect]);
  /** Goes on here with what the other device plays. */
  const playHere = useCallback(() => {
    const { store: s, remote: r, theirs: q } = ref.current;
    if (!r) return;
    if (!q) return send(r.id, { type: 'handoff', to: myId.current }); // an app that does not share its queue yet
    s.adopt({ queue: q.queue, index: q.index, pos: posOf(r), shuffle: r.state!.shuffle, repeat: r.state!.repeat });
    send(r.id, { type: 'pause' });
    setActive('');
  }, [send]);

  /** Does what another device asks for. */
  const run = useCallback((c: Command) => {
    const s = ref.current.store, base = mine.current.base;
    const place = (i: number, id: string) => {
      if (s.queue[i + base]?.id === id) return i + base;
      const later = s.queue.findIndex((t, k) => k > s.index && t.id === id);
      return later < 0 ? s.queue.findIndex((t) => t.id === id) : later;
    };
    if (c.type === 'toggle') s.togglePlay();
    else if (c.type === 'next') s.next();
    else if (c.type === 'prev') s.prev();
    else if (c.type === 'pause') s.pause();
    else if (c.type === 'seek') s.seek(c.s);
    else if (c.type === 'transfer') s.adopt(c);
    else if (c.type === 'handoff') playOn(c.to);
    else if (c.type === 'video') { if (s.hasVideo && s.videoOn !== c.on) press('video'); } // the page around the video differs per device
    else if (c.type === 'jump') { const i = place(c.i, c.id); if (i >= 0) s.playList(s.queue, i); }
    else if (c.type === 'remove') s.removeFromQueue(place(c.i, c.id));
    else if (c.type === 'move') { const i = place(c.i, c.id); s.moveQueue(i, i + c.to - c.i); }
    else if (c.type === 'add') { if (c.next) s.playNext(c.t); else s.enqueue(c.t); }
    else if (c.type === 'radio') s.playRadio(c.t);
    else if (c.type === 'refresh') void s.refreshQueue();
    else if (c.type === 'order') s.setOrder(c.shuffle, c.repeat);
  }, [playOn]);

  /* ---------- The exchange with the server ---------- */
  useEffect(() => {
    let stopped = false, turn = 0, mark = '', done = 0, fails = 0;
    let cancel = () => {}, abort: AbortController | null = null, open = false;
    let heard = 0; // the newest request that was answered
    const tick = async () => {
      const me = ++turn;
      resting.current = false;
      cancel();
      // What an open request waits for is out of date. Any other is about to be answered, and whether this account may play counts
      // even when more was pressed since: somebody who skips fast would never hear it.
      if (open) abort?.abort();
      open = false;
      if (stopped) return;
      const ctl = abort = new AbortController();
      let pause = 0;
      try {
        myId.current ||= await deviceId();
        if (me !== turn) return;
        const { store: s, open: listOpen, remote: r, reported: others, queues: known } = ref.current;
        const m = share(), t = s.current;
        const upload = !!t && m.sent !== m.v;
        const watch = attentive() && (!!r || listOpen);
        const stay = !upload && (watch || others.some((d) => d.state?.watch));
        const pos = played.get();
        Object.assign(m, { pos, at: Date.now(), playing: s.playing });
        const state: Playing | null = t ? {
          title: t.title, artist: t.artist, art: t.art, playing: s.playing, track: t, pos, dur: s.duration, busy: s.busy,
          qv: m.v, i: s.index - m.base, shuffle: s.shuffle, repeat: s.repeat, watch, n: m.n, did: done, ...(s.hasVideo ? { video: s.videoOn } : {}),
        } : { title: '', artist: '', playing: false, watch, n: m.n, did: done };
        const wait = stay && mark ? 20_000 : 0;
        open = wait > 0;
        const giveUp = setTimeout(() => ctl.abort(), wait + 12_000);
        const res = await post('/api/me/devices', {
          id: myId.current, name: deviceName(), state, done, mark, wait, stops: true, have: Object.values(known).map((q) => q.v),
          ...(upload ? { queue: { v: m.v, tracks: s.queue.slice(m.base, m.base + SHARE) } } : {}),
        }, ctl.signal);
        const d = res.ok ? await res.json() : null;
        clearTimeout(giveUp);
        if (d && !stopped && me > heard) { heard = me; setRefused(typeof d.error === 'string' ? d.error : ''); }
        if (stopped || me !== turn) return;
        if (!d) throw new Error();
        fails = 0;
        if (upload) m.sent = m.v;
        mark = d.mark ?? '';
        const got = Date.now();
        const list = (d.devices as (Device & { queue?: { v: string; tracks: Track[] } })[]).map(({ queue: _, ...x }) => ({ ...x, got }));
        const sent = (d.devices as { id: string; queue?: { v: string; tracks: Track[] } }[]).filter((x) => x.queue);
        if (sent.length) setQueues((all) => ({ ...all, ...Object.fromEntries(sent.map((x) => [x.id, x.queue!])) }));
        setReported(list);
        const has = (x: Device) => { const q = sent.find((y) => y.id === x.id)?.queue ?? known[x.id]; return q && q.v === x.state?.qv ? q.tracks : undefined; };
        setExpected((e) => {
          const x = e && list.find((y) => y.id === e.id), st = x?.state, p = e?.patch;
          if (!e || !x || !st || !p || !e.cmd || !(st.did! >= e.cmd)) return e;
          // it was carried out: keep the picture only until the player there has caught up with it
          const same = (p.playing === undefined || p.playing === (st.playing || !!st.busy)) && (!p.track || p.track.id === st.track?.id)
            && (p.pos === undefined || p.playing === false || Math.abs(posOf(x) - (p.pos + (Date.now() - e.at) / 1000)) < 4)
            && (!p.queue || ids(p.queue.slice(0, 60)) === ids(has(x)?.slice(0, 60)))
            && (p.video === undefined || p.video === st.video) && (p.shuffle === undefined || p.shuffle === st.shuffle) && (p.repeat === undefined || p.repeat === st.repeat);
          return same ? null : e;
        });
        const playing = list.find((x) => x.state?.playing || x.state?.busy);
        if (playing && !ref.current.store.playing && !ref.current.store.resolving) setActive(playing.id);
        for (const { id, cmd } of d.commands as { id: number; cmd: Command }[]) if (id > done) { done = id; run(cmd); }
        if (d.done > done) done = d.done;
        // liked songs or playlists changed somewhere else
        for (const [key, at] of Object.entries(d.versions as Record<string, number>)) {
          const before = versions.current[key];
          if (before !== undefined && before !== at && !hasPending(key as 'favs')) {
            if (key === 'favs') ref.current.store.reloadFavs(); else void reloadPlaylists();
          }
          versions.current[key] = at;
        }
        if (d.commands.length) mine.current.n++;
        const using = onScreen() || ref.current.store.playing;
        const near = attentive() && (listOpen || !!r), told = list.some((x) => x.state?.watch);
        pause = d.commands.length || near || told ? 50 : list.length ? (using ? 3000 : 10_000) : using ? 5000 : 20_000;
      } catch {
        if (stopped || me !== turn) return;
        pause = Math.min(attentive() ? 6000 : 20_000, 2000 * 2 ** fails++); // offline
      }
      resting.current = true;
      cancel = after(pause, tick);
    };
    poll.current = () => { void tick(); };
    void tick();
    const off = onReturn(() => { void tick(); });
    const again = onTried(() => { if (resting.current) void tick(); });
    return () => { stopped = true; turn++; cancel(); abort?.abort(); off(); again(); };
  }, [run]);

  // Tell the others at once when anything they show changes, or the list is opened.
  useEffect(() => { news(); }, [store.current?.id, store.playing, store.busy, store.videoOn, store.hasVideo, store.queue, store.index, store.shuffle, store.repeat, open, remote?.id, news]);
  // ...and when the song jumps, or stops to load.
  useEffect(() => played.on(() => {
    const m = mine.current;
    if (m.at && Math.abs(played.get() - (m.pos + (m.playing ? (Date.now() - m.at) / 1000 : 0))) > 2) { m.pos = played.get(); m.at = Date.now(); news(); }
  }), [news]);

  // Starting to play here takes over: the others pause.
  const was = useRef(false);
  useEffect(() => {
    if (store.playing && !was.current) {
      setActive('');
      for (const d of ref.current.devices) if (d.state?.playing) send(d.id, { type: 'pause' });
    }
    was.current = store.playing;
  }, [store.playing, send]);

  // The position on screen: this device's own, or the other's, which goes on by itself between two reports.
  useLayoutEffect(() => {
    if (!remote?.state?.track) { const own = () => shown.set(played.get()); own(); return played.on(own); }
    const end = remote.state.dur || (remote.state.track.ms || 0) / 1000 || Infinity;
    const theirsNow = () => shown.set(Math.min(posOf(remote), end));
    theirsNow();
    if (!remote.state.playing) return;
    const t = setInterval(theirsNow, 250);
    return () => clearInterval(t);
  }, [remote]);

  // What the rest of the app sees: its own player, or a view of the other device's.
  const videosOn = useVideosOn();
  const view = useMemo<Store>(() => {
    if (!remote?.state?.track) return store;
    const st = remote.state, id = remote.id, dur = st.dur || (st.track!.ms || 0) / 1000;
    const { queue, index } = theirs ?? { queue: [st.track!], index: 0 };
    const shuffle = theirs ? !!st.shuffle : store.shuffle, repeat = theirs ? st.repeat ?? 'off' : store.repeat;
    const pick = (list: Track[], i: number) => send(id, { type: 'transfer', queue: list.slice(i, i + 100), index: 0, pos: 0, shuffle, repeat });
    const jump = (i: number) => {
      const t = queue[i];
      if (!t) return;
      send(id, { type: 'jump', i, id: t.id });
      expect(id, { track: t, i, pos: 0, playing: true, busy: true });
    };
    /** For an app there that is too old to know the command. */
    const needs = () => { if (!theirs) store.notify(`Update Mujik on ${remote.name} to change its queue from here.`); return !!theirs; };
    const change = (q: Track[], cmd: Command, say = '') => { if (q === queue) return; send(id, cmd); expect(id, { queue: q, i: index }); if (say) store.notify(say); };
    const order = (s: boolean, r: Repeat) => { if (needs()) { send(id, { type: 'order', shuffle: s, repeat: r }); expect(id, { shuffle: s, repeat: r }); } };
    return {
      ...store,
      current: st.track!, playing: st.playing || !!st.busy, busy: !!st.busy, duration: dur, resolving: false, preview: false, queue, index, shuffle, repeat,
      // the picture belongs to the device that plays the song
      hasVideo: videosOn && st.video !== undefined, videoOn: !!st.video,
      showVideo: (on) => { send(id, { type: 'video', on }); if (on && Platform.OS !== 'web') store.notify(`Showing the video on ${remote.name}`); },
      togglePlay: () => send(id, { type: 'toggle' }),
      pause: () => send(id, { type: 'pause' }),
      next: () => {
        if (!theirs || (index + 1 >= queue.length && !(shuffle && queue.length > 1))) return send(id, { type: 'next' });
        if (!shuffle) return jump(index + 1);
        let j = index;
        while (j === index) j = Math.floor(Math.random() * queue.length);
        jump(j);
      },
      prev: () => { if (!theirs) send(id, { type: 'prev' }); else if (shown.get() > 3 || !index) send(id, { type: 'seek', s: 0 }); else jump(index - 1); },
      seek: (s) => send(id, { type: 'seek', s }),
      // a song picked here plays on the device that has the music; one picked on a TV plays on the TV, and the other device pauses
      playList: (list, i, made) => { if (theirs && list === queue) jump(i); else if (isTV) store.playList(list, i, made); else pick(Q.start(list, i, made), i); },
      playRadio: (t) => { if (isTV) store.playRadio(t); else if (theirs) { send(id, { type: 'radio', t }); expect(id, { track: t, queue: [t], i: 0, pos: 0, playing: true, busy: true }); } else pick([t], 0); },
      enqueue: (t) => { if (needs()) change(Q.add(queue, index, t), { type: 'add', t, next: false }, `Added “${t.title}” to queue`); },
      playNext: (t) => { if (needs()) change(Q.addNext(queue, index, t), { type: 'add', t, next: true }, `“${t.title}” will play next`); },
      removeFromQueue: (i) => change(Q.remove(queue, index, i), { type: 'remove', i, id: queue[i]?.id }),
      // the new songs come with that device's queue; if they do not, nobody waits for them any longer than this
      refreshQueue: () => { if (!needs()) return Promise.resolve(); send(id, { type: 'refresh' }); return new Promise((done) => after(8000, () => done(0))); },
      moveQueue: (i, to) => change(Q.move(queue, index, i, to), { type: 'move', i, id: queue[i]?.id, to }),
      toggleShuffle: () => order(!shuffle, repeat),
      cycleRepeat: () => order(shuffle, repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off'),
    };
  }, [store, remote, theirs, videosOn, send, expect]);
  const ready = usePublished(view);
  const value = useMemo<Connect>(() => ({ devices, remote, send, playOn, playHere, setOpen }), [devices, remote, send, playOn, playHere]);

  return (
    <Ctx.Provider value={value}>
      {ready ? children : null}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'flex-end' }}>
          <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 520, backgroundColor: '#2B2142', borderTopLeftRadius: 40, borderTopRightRadius: 40, padding: 22, paddingBottom: 34, cursor: 'auto' }}>
            <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: '#5A4B80', alignSelf: 'center', marginBottom: 16 }} />
            <Text style={{ color: C.text, fontSize: 28, fontFamily: 'BricolageGrotesque_800ExtraBold', letterSpacing: -0.8, marginBottom: 4 }}>Devices</Text>
            <Text style={{ color: C.dim, fontSize: 14, marginBottom: 14 }}>Choose where the music plays.</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 10, borderRadius: 26, backgroundColor: remote ? '#3A2E57' : 'rgba(92,224,192,0.14)' }}>
              <Icon name={Platform.OS === 'web' ? 'desktop-outline' : 'phone-portrait-outline'} size={32} color={remote ? C.dim : C.mint} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: remote ? C.text : C.mint, fontWeight: '700' }}>{deviceName()} (this device)</Text>
                <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13 }}>{remote ? `Controlling ${remote.name}` : store.current ? `${store.playing ? 'Playing' : 'Paused'}: ${store.current.title}` : 'Nothing playing'}</Text>
                {!!remote && <Pressable onPress={() => { playHere(); setOpen(false); }} style={{ marginTop: 6 }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Play here</Text></Pressable>}
              </View>
            </View>
            {!devices.length && <Text style={{ color: C.dim, lineHeight: 20 }}>No other device is online. Open Mujik on another phone or computer and sign in to the same account.</Text>}
            {devices.map((d) => (
              <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 10, borderRadius: 26, backgroundColor: d.state?.playing ? 'rgba(92,224,192,0.14)' : '#3A2E57' }}>
                {d.state?.title ? <Art uri={d.state.art} seed={d.state.title} size={44} /> : <Icon name={/Android|iPhone/.test(d.name) ? 'phone-portrait-outline' : 'desktop-outline'} size={44} color={C.dim} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: d.state?.playing ? C.mint : C.text, fontWeight: '700' }}>{d.name}</Text>
                  <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13 }}>{d.state?.title ? `${d.state.playing ? 'Playing' : 'Paused'}: ${d.state.title} · ${d.state.artist}` : 'Nothing playing'}</Text>
                  <View style={{ flexDirection: 'row', gap: 16, marginTop: 6 }}>
                    {(remote ? remote.id !== d.id : !!store.current) && <Pressable onPress={() => { playOn(d.id); setOpen(false); }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Play on this</Text></Pressable>}
                  </View>
                </View>
                {!!d.state?.title && (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <IconBtn name="play-skip-back" size={18} color={C.text} onPress={() => send(d.id, { type: 'prev' })} />
                    <IconBtn name={d.state.playing ? 'pause' : 'play'} size={24} color={C.text} onPress={() => send(d.id, { type: 'toggle' })} />
                    <IconBtn name="play-skip-forward" size={18} color={C.text} onPress={() => send(d.id, { type: 'next' })} />
                  </View>
                )}
              </View>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </Ctx.Provider>
  );
}

/** Shown above the player while it is showing another device's song. */
export function RemoteBar() {
  const { remote, playHere, setOpen } = useContext(Ctx);
  if (!remote?.state) return null;
  return (
    <View style={{ marginHorizontal: 14, marginBottom: 10, paddingVertical: 6, paddingLeft: 14, paddingRight: 6, borderRadius: 18, backgroundColor: '#1F3A3A', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={() => setOpen(true)} style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: C.mint, fontWeight: '700', fontSize: 13 }}>{remote.state.video ? 'Video on' : remote.state.playing ? 'Playing on' : 'Paused on'} {remote.name}</Text>
      </Pressable>
      <Pressable onPress={playHere} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: C.green }}>
        <Text style={{ color: '#1A0F14', fontWeight: '800', fontSize: 12 }}>Play here</Text>
      </Pressable>
    </View>
  );
}

/** Opens the device list; green while another device is playing. */
export function DevicesButton({ size, tonal }: { size?: number; /** draws the button itself */ tonal?: (press: () => void, on: boolean) => React.ReactNode }) {
  const { devices, setOpen } = useContext(Ctx);
  if (tonal) return tonal(() => setOpen(true), devices.some((d) => d.state?.playing));
  return <IconBtn name="phone-portrait-outline" label="Devices" size={size} color={devices.some((d) => d.state?.playing) ? C.amber : C.text} onPress={() => setOpen(true)} />;
}
