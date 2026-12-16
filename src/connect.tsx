/**
 * Cross-device playback, like Spotify Connect: see what your other signed-in devices are playing, control them, and move
 * playback between them. Each device polls /api/me/devices; commands for it come back in the same reply.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './icon';
import type { Track } from './api';
import { authFetch } from './auth';
import { hasPending } from './persist';
import { reloadPlaylists } from './playlists';
import { useStore } from './store';
import { Art, C, IconBtn } from './ui';

type Playback = { title: string; artist: string; art?: string; playing: boolean } | null;
type Device = { id: string; name: string; state: Playback };
type Handover = { queue: Track[]; index: number; pos: number; shuffle: boolean; repeat: 'off' | 'all' | 'one' };
type Command = { type: 'toggle' | 'next' | 'prev' } | ({ type: 'transfer' } & Handover) | { type: 'handoff'; to: string };

type Connect = { devices: Device[]; me: string; send: (to: string, cmd: Command) => void; playOn: (to: string) => void; setOpen: (v: boolean) => void };
const Ctx = createContext<Connect>({ devices: [], me: '', send: () => {}, playOn: () => {}, setOpen: () => {} });

export const useConnect = () => useContext(Ctx);
export const deviceName = () => {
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
  const ref = useRef({ store, open, others: 0 });
  useEffect(() => { ref.current = { store, open, others: devices.length }; });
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
    if (cmd.type === 'toggle') setDevices((l) => l.map((d) => (d.id === to && d.state ? { ...d, state: { ...d.state, playing: !d.state.playing } } : d)));
    post('/api/me/command', { to, cmd }).then(() => { setTimeout(() => poll.current(), 800); setTimeout(() => poll.current(), 2500); }).catch(() => ref.current.store.notify('Couldn’t reach that device.'));
  }, []);

  /** Move what is playing here to another device. */
  const playOn = useCallback((to: string) => {
    const h = handover();
    if (!h) return;
    send(to, { type: 'transfer', ...h });
    ref.current.store.pause();
  }, [send]);

  const run = useCallback((c: Command) => {
    const s = ref.current.store;
    if (c.type === 'toggle') s.togglePlay();
    else if (c.type === 'next') s.next();
    else if (c.type === 'prev') s.prev();
    else if (c.type === 'transfer') s.adopt(c);
    else if (c.type === 'handoff') playOn(c.to);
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
        const state: Playback = s.current ? { title: s.current.title, artist: s.current.artist, art: s.current.art, playing: s.playing } : null;
        const r = await post('/api/me/devices', { id: myId.current, name: deviceName(), state });
        if (r.ok && !stopped) {
          const d = await r.json();
          setDevices(d.devices);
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
      if (!stopped) timer = setTimeout(tick, ref.current.open || ref.current.others ? 2000 : 6000);
    };
    poll.current = () => { void tick(); };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [run]);

  // Tell the others at once when the song or play state changes, or the list is opened.
  useEffect(() => { poll.current(); }, [store.current?.id, store.playing, open]);

  return (
    <Ctx.Provider value={{ devices, me: myId.current, send, playOn, setOpen }}>
      {children}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'flex-end' }}>
          <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 520, backgroundColor: '#2B2142', borderTopLeftRadius: 40, borderTopRightRadius: 40, padding: 22, paddingBottom: 34, cursor: 'auto' }}>
            <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: '#5A4B80', alignSelf: 'center', marginBottom: 16 }} />
            <Text style={{ color: C.text, fontSize: 28, fontFamily: 'BricolageGrotesque_800ExtraBold', letterSpacing: -0.8, marginBottom: 4 }}>Rooms</Text>
            <Text style={{ color: C.dim, fontSize: 14, marginBottom: 14 }}>Same account, every screen. This device: {deviceName()}</Text>
            {!devices.length && <Text style={{ color: C.dim, lineHeight: 20 }}>Open Mujik on another phone or computer and sign in to the same account to see it here.</Text>}
            {devices.map((d) => (
              <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, marginBottom: 10, borderRadius: 26, backgroundColor: d.state?.playing ? 'rgba(92,224,192,0.14)' : '#3A2E57' }}>
                {d.state ? <Art uri={d.state.art} seed={d.state.title} size={44} /> : <Icon name={/Android|iPhone/.test(d.name) ? 'phone-portrait-outline' : 'desktop-outline'} size={44} color={C.dim} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: d.state?.playing ? C.mint : C.text, fontWeight: '700' }}>{d.name}</Text>
                  <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13 }}>{d.state ? `${d.state.playing ? 'Playing' : 'Paused'}: ${d.state.title} · ${d.state.artist}` : 'Nothing playing'}</Text>
                  <View style={{ flexDirection: 'row', gap: 16, marginTop: 6 }}>
                    {!!store.current && <Pressable onPress={() => { playOn(d.id); setOpen(false); }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Play on this</Text></Pressable>}
                    {!!d.state && <Pressable onPress={() => { send(d.id, { type: 'handoff', to: myId.current }); setOpen(false); }}><Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Listen here</Text></Pressable>}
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

/**
 * Shown above the player while another device is playing and this one is not: what it is playing, with controls, and a button to
 * bring the music here.
 */
export function RemoteBar() {
  const { devices, send, me } = useContext(Ctx);
  const store = useStore();
  const d = devices.find((x) => x.state?.playing);
  if (!d?.state || store.playing) return null;
  return (
    <View style={{ marginHorizontal: 12, marginBottom: 8, padding: 10, borderRadius: 28, backgroundColor: '#1F3A3A', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Art uri={d.state.art} seed={d.state.title} size={40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: C.text, fontWeight: '700', fontSize: 14 }}>{d.state.title}</Text>
        <Text numberOfLines={1} style={{ color: C.green, fontSize: 12 }}>Playing on {d.name}</Text>
      </View>
      <IconBtn name="play-skip-back" size={20} color={C.text} onPress={() => send(d.id, { type: 'prev' })} />
      <IconBtn name={d.state.playing ? 'pause' : 'play'} size={26} color={C.text} onPress={() => send(d.id, { type: 'toggle' })} />
      <IconBtn name="play-skip-forward" size={20} color={C.text} onPress={() => send(d.id, { type: 'next' })} />
      <Pressable onPress={() => send(d.id, { type: 'handoff', to: me })} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14, backgroundColor: C.green }}>
        <Text style={{ color: '#1A0F14', fontWeight: '800', fontSize: 12 }}>Listen here</Text>
      </Pressable>
    </View>
  );
}

/** Opens the device list; green while another device is playing. */
export function DevicesButton({ size }: { size?: number }) {
  const { devices, setOpen } = useContext(Ctx);
  return <IconBtn name="phone-portrait-outline" size={size} color={devices.some((d) => d.state?.playing) ? C.green : C.dim} onPress={() => setOpen(true)} />;
}
