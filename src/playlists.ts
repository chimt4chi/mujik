import { useEffect, useState } from 'react';
import type { Track } from './api';
import { onUserChange } from './auth';
import { loadDoc, saveDoc } from './persist';

/** The signed-in listener's own playlists: stored in the database (with a copy on the device, see persist.ts). */
export type MyPlaylist = { id: string; name: string; tracks: Track[] };
let lists: MyPlaylist[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

const commit = (next: MyPlaylist[]) => {
  lists = next;
  saveDoc('playlists', next);
  emit();
};

export function loadPlaylists(): Promise<void> {
  loading ??= loadDoc<MyPlaylist[]>('playlists')
    .then((v) => { if (Array.isArray(v)) lists = v; })
    .catch(() => {})
    .then(() => { loaded = true; emit(); });
  return loading;
}
// A different listener signed in: forget the previous one's playlists.
onUserChange(() => { lists = []; loaded = false; loading = null; emit(); });
/** Another device changed the playlists: fetch them again. */
export async function reloadPlaylists(): Promise<void> {
  const v = await loadDoc<MyPlaylist[]>('playlists');
  if (Array.isArray(v)) { lists = v; emit(); }
}
export const getPlaylists = () => lists;
export const getPlaylist = (id: string) => lists.find((p) => p.id === id);

/** Re-renders the component whenever a playlist changes. */
export function usePlaylists(): MyPlaylist[] {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    subs.add(f);
    void loadPlaylists();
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