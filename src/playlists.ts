import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Track } from './api';

/** The listener's own playlists, kept on this device. */
export type MyPlaylist = { id: string; name: string; tracks: Track[] };
const KEY = 'mujik.playlists';
let lists: MyPlaylist[] = [];
const subs = new Set<() => void>();

const commit = (next: MyPlaylist[]) => {
  lists = next;
  AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  subs.forEach((f) => f());
};

AsyncStorage.getItem(KEY).then((v) => {
  try { if (v) { lists = JSON.parse(v); subs.forEach((f) => f()); } } catch {}
}).catch(() => {});

export const getPlaylists = () => lists;
export const getPlaylist = (id: string) => lists.find((p) => p.id === id);

/** Re-renders the component whenever a playlist changes. */
export function usePlaylists(): MyPlaylist[] {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    subs.add(f);
    return () => { subs.delete(f); };
  }, []);
  return lists;
}

export function createPlaylist(name: string, first?: Track): string {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  commit([...lists, { id, name: name.trim() || 'My playlist', tracks: first ? [first] : [] }]);
  return id;
}
export function addToPlaylist(id: string, t: Track) {
  commit(lists.map((p) => (p.id === id && !p.tracks.some((x) => x.id === t.id) ? { ...p, tracks: [...p.tracks, t] } : p)));
}
export function removeFromPlaylist(id: string, trackId: string) {
  commit(lists.map((p) => (p.id === id ? { ...p, tracks: p.tracks.filter((x) => x.id !== trackId) } : p)));
}
export function deletePlaylist(id: string) { commit(lists.filter((p) => p.id !== id)); }