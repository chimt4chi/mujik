/**
 * Songs kept on this device, to play without internet: ones their artist lets anyone download, and the listener's own files.
 * A song played from YouTube cannot be kept; a file of it that the listener owns can take its place.
 */
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Track } from './api';
import { drop, keepUrl, open, pick } from './files';
import { tagsOf } from './tags';

export type Saved = { t: Track; file: string; size: number; at: number; /** the listener's own file */ own?: boolean };
const KEY = 'mujik.saved';
let list: Saved[] = [];
let tracks: Track[] = [];
const by = new Map<string, Saved>(), coming = new Set<string>(), ready = new Map<string, string>(); // `ready`: where to play it from
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
function set(next: Saved[]) {
  list = next; tracks = next.map((x) => x.t);
  by.clear(); for (const x of next) by.set(x.t.id, x);
  emit();
}
const commit = (next: Saved[]) => { set(next); return AsyncStorage.setItem(KEY, JSON.stringify(next)); };
const loaded = AsyncStorage.getItem(KEY).then((v) => { if (v) set([...list, ...(JSON.parse(v) as Saved[]).filter((x) => !by.has(x.t.id))]); }).catch(() => {});

export const useSaved = (): Track[] => useSyncExternalStore(sub, () => tracks, () => tracks);
export const savedSize = () => list.reduce((n, x) => n + x.size, 0);
export type Kept = 'no' | 'coming' | 'yes';
const stateOf = (id: string): Kept => (coming.has(id) ? 'coming' : by.has(id) ? 'yes' : 'no');
export const useKept = (id: string): Kept => useSyncExternalStore(sub, () => stateOf(id), () => 'no');

/** Its file, when that is known without waiting. `undefined`: it has none; null: it has one that must be opened first. */
export const fileNow = (id: string): string | null | undefined => (by.has(id) ? ready.get(id) ?? null : undefined);
export async function fileOf(id: string): Promise<string | null> {
  await loaded;
  const x = by.get(id);
  if (!x) return null;
  const url = ready.get(id) ?? await open(x.file).catch(() => null);
  if (url) ready.set(id, url);
  else if (by.get(id) === x) void commit(list.filter((y) => y !== x)); // the device cleared it
  return url;
}

const nameFor = (id: string) => id.replace(/[^\w-]+/g, '_').slice(0, 80);
const plain = ({ auto: _, ...t }: Track): Track => t;
async function add(t: Track, get: () => Promise<{ file: string; size: number; t?: Track }>, own?: boolean): Promise<void> {
  await loaded;
  if (coming.has(t.id)) return;
  coming.add(t.id); emit();
  try {
    const got = await get(), song = plain(got.t ?? t), old = by.get(song.id);
    if (old && old.file !== got.file) void drop(old.file).catch(() => {});
    ready.delete(song.id);
    await commit([{ t: song, file: got.file, size: got.size, at: Date.now(), ...(own ? { own } : {}) }, ...list.filter((x) => x.t.id !== song.id)]);
  } finally { coming.delete(t.id); emit(); }
}
export const save = (t: Track, url: string): Promise<void> => add(t, () => keepUrl(nameFor(t.id), url));
export async function unsave(id: string): Promise<void> {
  const x = by.get(id);
  if (!x) return;
  ready.delete(id);
  await commit(list.filter((y) => y !== x));
  await drop(x.file).catch(() => {});
}

/** The same song gets the same id on every device. */
const idFor = (s: string) => { let a = 5381, b = 52711; for (const c of s.toLowerCase()) { a = (Math.imul(a, 33) ^ c.codePointAt(0)!) >>> 0; b = (Math.imul(b, 31) + c.codePointAt(0)!) >>> 0; } return 'own:' + a.toString(36) + b.toString(36); };
/** Lets the listener choose files of their own: for one song, or any number that become songs themselves. Gives how many were added. */
export async function addFiles(song?: Track): Promise<number> {
  const files = await pick(!song);
  let n = 0;
  for (const f of files) {
    const ext = /\.(\w{2,5})$/.exec(f.name)?.[1].toLowerCase() ?? 'mp3', t0: Track = song ?? { id: idFor(f.name), title: f.name, artist: '', album: '', art: '', ms: 0 };
    await add(t0, async () => {
      const file = `${nameFor(t0.id)}.${ext}`, { size, head } = await f.take(file);
      if (!size) throw new Error('empty file');
      if (song) return { file, size };
      const tag = tagsOf(head, f.name);
      return { file, size, t: { ...t0, ...tag, id: idFor(`${tag.artist}|${tag.title}`) } };
    }, true);
    n++;
  }
  return n;
}
