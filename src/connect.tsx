/**
 * Cross-device playback, like Spotify Connect: one device at a time plays, every other signed-in device shows that song in its
 * own player and controls it, and playback can be moved between them. Each device polls /api/me/devices; commands for it come back in the same reply.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './icon';
import type { Track } from './api';
import { authFetch } from './auth';
import { hasPending } from './persist';
import { reloadPlaylists } from './playlists';
import { StoreContext, useStore, type Store } from './store';
import { press } from './shortcuts';
import { isTV } from './tv';
import { Art, C, IconBtn } from './ui';

type Playback = { title: string; artist: string; art?: string; playing: boolean; track?: Track; pos?: number; dur?: number; /** whether its video is on; missing when it has none */ video?: boolean } | null;
type Device = { id: string; name: string; state: Playback; age?: number; got?: number };
type Handover = { queue: Track[]; index: number; pos: number; shuffle: boolean; repeat: 'off' | 'all' | 'one' };
type Command = { type: 'toggle' | 'next' | 'prev' | 'pause' } | { type: 'seek'; s: number } | ({ type: 'transfer' } & Handover) | { type: 'handoff'; to: string } | { type: 'video'; on: boolean };

type Connect = { devices: Device[]; me: string; remote: Device | null; here: string; send: (to: string, cmd: Command) => void; playOn: (to: string) => void; setOpen: (v: boolean) => void };
const Ctx = createContext<Connect>({ devices: [], me: '', remote: null, here: '', send: () => {}, playOn: () => {}, setOpen: () => {} });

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

const post = (path: string, body: unknown) => authFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export function ConnectProvider({ children }: { children: React.ReactNode }) {
  const store = useStore();
  const [devices, setDevices] = useState<Device[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(''); // the other device that has the music, if it is not this one
  const [now, setNow] = useState(() => Date.now());
  // the device whose song this one shows: never while this one is playing or about to
  const remote = store.playing || store.resolving ? null
    : devices.find((d) => d.id === active && d.state?.track) || (!store.current ? devices.find((d) => d.state?.track) : undefined) || null;
  const ref = useRef({ store, open, devices });
  useEffect(() => { ref.current = { store, open, devices }; });
  /** What a command will do, shown until the other device reports it. */
  const expected = useRef<{ id: string; patch: Partial<NonNullable<Playback>>; until: number } | null>(null);
  const expect = (id: string, patch: Partial<NonNullable<Playback>>) => {
    expected.current = { id, patch, until: Date.now() + 3500 };
    setDevices((l) => l.map((d) => (d.id === id && d.state ? { ...d, age: 0, got: Date.now(), state: { ...d.state, ...patch } } : d)));
  };
  const posOf = (d: Device) => (d.state?.pos || 0) + (d.state?.playing ? Math.max(0, now - (d.got || now) + (d.age || 0)) / 1000 : 0);
  const myId = useRef('');
  const versions = useRef<Record<string, number>>({});
  const poll = useRef<() => void>(() => {});

  const handover = (): Handover | null => {
    const s = ref.current.store;
    if (!s.current) return null;
    // the server limits a command's size, so send a window of the queue starting at the current song
    return { queue: s.queue.slice(s.index, s.index + 100), index: 0, pos: s.position, shuffle: s.shuffle, repeat: s.repeat };
  };

  const send = useCallback((to: string, cmd: Command) => {
    const d = ref.current.devices.find((x) => x.id === to);
    if (d?.state && cmd.type === 'toggle') expect(to, { playing: !d.state.playing, pos: (d.state.pos || 0) + (d.state.playing ? (Date.now() - (d.got || Date.now()) + (d.age || 0)) / 1000 : 0) });
    if (d?.state && cmd.type === 'seek') expect(to, { pos: cmd.s });
    post('/api/me/command', { to, cmd }).then(() => { setTimeout(() => poll.current(), 800); setTimeout(() => poll.current(), 2500); }).catch(() => ref.current.store.notify('Couldn’t reach that device.'));
  }, []);

  /** Move what is playing here to another device. */
  const playOn = useCallback((to: string) => {
    const h = handover();
    if (!h) return;
    send(to, { type: 'transfer', ...h });
    ref.current.store.pause();
    setActive(to);
  }, [send]);

  const run = useCallback((c: Command) => {
    const s = ref.current.store;
    if (c.type === 'toggle') s.togglePlay();
    else if (c.type === 'next') s.next();
    else if (c.type === 'prev') s.prev();
    else if (c.type === 'pause') s.pause();
    else if (c.type === 'seek') s.seek(c.s);
    else if (c.type === 'transfer') s.adopt(c);
    else if (c.type === 'handoff') playOn(c.to);
    else if (c.type === 'video' && s.hasVideo && s.videoOn !== c.on) press('video'); // the page around the video differs per device
  }, [playOn]);

  useEffect(() => {
    let stopped = false, busy = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      clearTimeout(timer);
      if (stopped || busy) return;
      busy = true;
      try {
        myId.current ||= await deviceId();
        const s = ref.current.store;
        const state: Playback = s.current
          ? { title: s.current.title, artist: s.current.artist, art: s.current.art, playing: s.playing, track: s.current, pos: s.position, dur: s.duration, ...(s.hasVideo ? { video: s.videoOn } : {}) }
          : null;
        const r = await post('/api/me/devices', { id: myId.current, name: deviceName(), state });
        if (r.ok && !stopped) {
          const d = await r.json();
          const got = Date.now(), hold = expected.current;
          const list = (d.devices as Device[]).map((x) => ({ ...x, got, ...(hold && hold.id === x.id && hold.until > got && x.state ? { age: 0, state: { ...x.state, ...hold.patch } } : {}) }));
          setDevices(list);
          const playing = list.find((x) => x.state?.playing);
          if (playing && !ref.current.store.playing && !ref.current.store.resolving) setActive(playing.id);
          for (const c of d.commands as Command[]) run(c);
          // liked songs or playlists changed somewhere else
          for (const [key, at] of Object.entries(d.versions as Record<string, number>)) {
            const before = versions.current[key];
            if (before !== undefined && before !== at && !hasPending(key as 'favs')) {
              if (key === 'favs') ref.current.store.reloadFavs(); else void reloadPlaylists();
            }
            versions.current[key] = at;
          }
        }
      } catch { /* offline: try again on the next tick */ }
      busy = false;
      // quicker while another device is around or the device list is showing
      if (!stopped) timer = setTimeout(tick, ref.current.open || ref.current.devices.length ? 2000 : 6000);
    };
    poll.current = () => { void tick(); };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [run]);

  // Tell the others at once when the song or play state changes, or the list is opened.
  useEffect(() => { poll.current(); }, [store.current?.id, store.playing, store.videoOn, store.hasVideo, open]);
  // Android holds back timers while the phone is locked; the player's own progress keeps the reports going there.
  const beat = Math.floor(store.position / 3);
  useEffect(() => { if (Platform.OS !== 'web') poll.current(); }, [beat]);

  // Starting to play here takes over: the others pause.
  const was = useRef(false);
  useEffect(() => {
    if (store.playing && !was.current) {
      setActive('');
      for (const d of ref.current.devices) if (d.state?.playing) { expect(d.id, { playing: false }); send(d.id, { type: 'pause' }); }
    }
    was.current = store.playing;
  }, [store.playing, send]);

  const mirroring = !!remote?.state?.playing;
  useEffect(() => {
    if (!mirroring) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [mirroring]);

  // What the rest of the app sees: its own player, or a view of the other device's.
  const view = useMemo<Store>(() => {
    if (!remote?.state?.track) return store;
    const st = remote.state, id = remote.id, dur = st.dur || (st.track!.ms || 0) / 1000;
    const pos = Math.min(posOf(remote), dur || Infinity);
    return {
      ...store,
      current: st.track!, playing: st.playing, position: pos, duration: dur, resolving: false, preview: false,
      // the picture belongs to the device that plays the song
      hasVideo: st.video !== undefined, videoOn: !!st.video,
      showVideo: (on) => { expect(id, { video: on }); send(id, { type: 'video', on }); if (on && Platform.OS !== 'web') store.notify(`Showing the video on ${remote.name}`); },
      togglePlay: () => send(id, { type: 'toggle' }),
      pause: () => send(id, { type: 'pause' }),
      next: () => send(id, { type: 'next' }),
      prev: () => send(id, { type: 'prev' }),
      seek: (s) => send(id, { type: 'seek', s }),
      // a song picked here plays on the device that has the music; one picked on a TV plays on the TV, and the other device pauses
      playList: isTV ? store.playList : (list, i) => send(id, { type: 'transfer', queue: list.slice(i, i + 100), index: 0, pos: 0, shuffle: store.shuffle, repeat: store.repeat }),
    };
  }, [store, remote, now, send]);

  return (
    <Ctx.Provider value={{ devices, me: myId.current, remote, here: deviceName(), send, playOn, setOpen }}>
      <StoreContext.Provider value={view}>{children}</StoreContext.Provider>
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
                {!!remote && <Pressable onPress={() => { send(remote.id, { type: 'handoff', to: myId.current }); setOpen(false); }} style={{ marginTop: 6 }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Play here</Text></Pressable>}
              </View>
            </View>
            {!devices.length && <Text style={{ color: C.dim, lineHeight: 20 }}>No other device is online. Open Mujik on another phone or computer and sign in to the same account.</Text>}
            {devices.map((d) => (
              <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 10, borderRadius: 26, backgroundColor: d.state?.playing ? 'rgba(92,224,192,0.14)' : '#3A2E57' }}>
                {d.state ? <Art uri={d.state.art} seed={d.state.title} size={44} /> : <Icon name={/Android|iPhone/.test(d.name) ? 'phone-portrait-outline' : 'desktop-outline'} size={44} color={C.dim} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: d.state?.playing ? C.mint : C.text, fontWeight: '700' }}>{d.name}</Text>
                  <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13 }}>{d.state ? `${d.state.playing ? 'Playing' : 'Paused'}: ${d.state.title} · ${d.state.artist}` : 'Nothing playing'}</Text>
                  <View style={{ flexDirection: 'row', gap: 16, marginTop: 6 }}>
                    {(remote ? remote.id !== d.id : !!store.current) && <Pressable onPress={() => { if (remote) { send(remote.id, { type: 'handoff', to: d.id }); setActive(d.id); } else playOn(d.id); setOpen(false); }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Play on this</Text></Pressable>}
                  </View>
                </View>
                {!!d.state && (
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
  const { remote, send, me, setOpen } = useContext(Ctx);
  if (!remote?.state) return null;
  return (
    <View style={{ marginHorizontal: 12, marginBottom: 8, paddingVertical: 6, paddingLeft: 14, paddingRight: 6, borderRadius: 18, backgroundColor: '#1F3A3A', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={() => setOpen(true)} style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: C.mint, fontWeight: '700', fontSize: 13 }}>{remote.state.video ? 'Video on' : remote.state.playing ? 'Playing on' : 'Paused on'} {remote.name}</Text>
      </Pressable>
      <Pressable onPress={() => send(remote.id, { type: 'handoff', to: me })} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: C.green }}>
        <Text style={{ color: '#1A0F14', fontWeight: '800', fontSize: 12 }}>Play here</Text>
      </Pressable>
    </View>
  );
}

/** Opens the device list; green while another device is playing. */
export function DevicesButton({ size }: { size?: number }) {
  const { devices, setOpen } = useContext(Ctx);
  return <IconBtn name="phone-portrait-outline" size={size} color={devices.some((d) => d.state?.playing) ? C.green : C.dim} onPress={() => setOpen(true)} />;
}
