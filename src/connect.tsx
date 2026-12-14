/**
 * Cross-device playback, like Spotify Connect: see what your other signed-in devices are playing, control them, and move
 * playback between them. Each device polls /api/me/devices; commands for it come back in the same reply.
 */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import type { Track } from './api';
import { authFetch } from './auth';
import { hasPending } from './persist';
import { reloadPlaylists } from './playlists';
import { useStore } from './store';
import { C, IconBtn } from './ui';

type Playback = { title: string; artist: string; playing: boolean } | null;
type Device = { id: string; name: string; state: Playback };
type Handover = { queue: Track[]; index: number; pos: number; shuffle: boolean; repeat: 'off' | 'all' | 'one' };
type Command = { type: 'toggle' | 'next' | 'prev' } | ({ type: 'transfer' } & Handover) | { type: 'handoff'; to: string };

type Connect = { devices: Device[]; send: (to: string, cmd: Command) => void; playOn: (to: string) => void; setOpen: (v: boolean) => void };
const Ctx = createContext<Connect>({ devices: [], send: () => {}, playOn: () => {}, setOpen: () => {} });

const deviceName = () => {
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
    post('/api/me/command', { to, cmd }).then(() => setTimeout(() => poll.current(), 1500)).catch(() => ref.current.store.notify('Couldn’t reach that device.'));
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
        const state: Playback = s.current ? { title: s.current.title, artist: s.current.artist, playing: s.playing } : null;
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
      if (!stopped) timer = setTimeout(tick, ref.current.open || ref.current.others ? 3000 : 10_000);
    };
    poll.current = () => { void tick(); };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [run]);

  // Tell the others at once when the song or play state changes, or the list is opened.
  useEffect(() => { poll.current(); }, [store.current?.id, store.playing, open]);

  return (
    <Ctx.Provider value={{ devices, send, playOn, setOpen }}>
      {children}
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 420, backgroundColor: '#282828', borderRadius: 12, padding: 20, cursor: 'auto' }}>
            <Text style={{ color: C.text, fontSize: 20, fontWeight: '800', marginBottom: 4 }}>Devices</Text>
            <Text style={{ color: C.dim, fontSize: 13, marginBottom: 12 }}>This device: {deviceName()}</Text>
            {!devices.length && <Text style={{ color: C.dim, lineHeight: 20 }}>Open Mujik on another phone or computer and sign in to the same account to see it here.</Text>}
            {devices.map((d) => (
              <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
                <Ionicons name={/Android|iPhone/.test(d.name) ? 'phone-portrait-outline' : 'desktop-outline'} size={24} color={d.state?.playing ? C.green : C.text} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: d.state?.playing ? C.green : C.text, fontWeight: '700' }}>{d.name}</Text>
                  <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13 }}>{d.state ? `${d.state.title} · ${d.state.artist}` : 'Nothing playing'}</Text>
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

/** Opens the device list; green while another device is playing. */
export function DevicesButton({ size }: { size?: number }) {
  const { devices, setOpen } = useContext(Ctx);
  return <IconBtn name="phone-portrait-outline" size={size} color={devices.some((d) => d.state?.playing) ? C.green : C.dim} onPress={() => setOpen(true)} />;
}
