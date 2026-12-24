/** Music files kept in the browser (or the desktop app), in its database. Mirrors files.ts. */
import type { Picked } from './files';

const HEAD = 1 << 20;
export const canKeep = typeof indexedDB !== 'undefined';
export const canPick = canKeep;

let db: Promise<IDBDatabase> | null = null;
const base = () => (db ??= new Promise<IDBDatabase>((done, fail) => {
  const r = indexedDB.open('mujik', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('music');
  r.onsuccess = () => done(r.result);
  r.onerror = () => fail(r.error);
}).catch((e) => { db = null; throw e; }));
async function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await base()).transaction('music', mode), r = ask(tx.objectStore('music'));
  return new Promise((done, fail) => { tx.oncomplete = () => done(r.result); tx.onerror = tx.onabort = () => fail(tx.error ?? r.error); });
}
/** Otherwise the browser may clear it when the disk is full. */
const forGood = () => { void navigator.storage?.persist?.().catch(() => {}); };

export async function keepUrl(name: string, url: string): Promise<{ file: string; size: number }> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`download ${r.status}`);
  const file = await r.blob();
  if (!/^(audio|application\/octet)/.test(file.type) || !file.size) throw new Error('not a song');
  await run('readwrite', (s) => s.put(file, name));
  forGood();
  return { file: name, size: file.size };
}

const urls = new Map<string, string>();
export async function open(name: string): Promise<string | null> {
  const old = urls.get(name);
  if (old) return old;
  const file = (await run('readonly', (s) => s.get(name))) as Blob | undefined;
  if (!file) return null;
  const url = URL.createObjectURL(file);
  urls.set(name, url);
  return url;
}
/** Its address stays valid until the page closes: the song may be playing. */
export async function drop(name: string): Promise<void> { urls.delete(name); await run('readwrite', (s) => s.delete(name)); }

export function pick(many: boolean): Promise<Picked[]> {
  return new Promise((done) => {
    const box = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*,.mp3,.m4a,.flac,.ogg,.opus,.wav,.aac', multiple: many });
    box.oncancel = () => done([]);
    box.onchange = () => done([...(box.files ?? [])].map((f) => ({
      name: f.name,
      take: async (as) => {
        await run('readwrite', (s) => s.put(f.slice(0, f.size, f.type), as));
        forGood();
        return { size: f.size, head: new Uint8Array(await f.slice(0, HEAD).arrayBuffer()) };
      },
    })));
    box.click();
  });
}
