/** Music files kept on the phone, by name: its folder can move when the app is updated. (files.web.ts does the same in a browser.) */
import { requireOptionalNativeModule } from 'expo';
import { isTV } from './tv';

const Files = () => require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
const at = (name: string) => `${Files().documentDirectory}music/${name}`;
const folder = () => Files().makeDirectoryAsync(at(''), { intermediates: true }).catch(() => {}); // it may be there already

/** A file the listener chose. `take` keeps a copy under a name and gives the start of it, where its title is. */
export type Picked = { name: string; take: (as: string) => Promise<{ size: number; head: Uint8Array }> };
const HEAD = 1 << 20;

/** The first installs of the app lack the part that handles files. */
export const canKeep = !isTV && !!requireOptionalNativeModule('ExponentFileSystem');
export const canPick = canKeep && !!requireOptionalNativeModule('FileSystem');

const KINDS: Record<string, string> = { wav: 'wav', wave: 'wav', 'x-wav': 'wav', flac: 'flac', 'x-flac': 'flac', mp4: 'm4a', 'x-m4a': 'm4a', aac: 'aac', ogg: 'ogg' };
/** Fetches a song. Its name gets the ending that fits, which iPhones go by. */
export async function keepUrl(base: string, url: string): Promise<{ file: string; size: number }> {
  const F = Files(), part = at(base + '.part');
  await folder();
  try {
    const got = await F.downloadAsync(url, part);
    if (got.status !== 200) throw new Error(`download ${got.status}`);
    const kind = Object.entries(got.headers).find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? '';
    if (!/^(audio|application\/octet)/.test(kind)) throw new Error('not a song');
    const file = `${base}.${KINDS[/^audio\/([\w-]+)/.exec(kind)?.[1] ?? ''] ?? 'mp3'}`;
    await F.deleteAsync(at(file), { idempotent: true });
    await F.moveAsync({ from: part, to: at(file) });
    return { file, size: await sizeOf(file) };
  } catch (e) { await F.deleteAsync(part, { idempotent: true }).catch(() => {}); throw e; }
}
const sizeOf = async (name: string) => { const i = await Files().getInfoAsync(at(name)); return i.exists ? i.size : 0; };

/** Where to play it from; null when it is gone. */
export async function open(name: string): Promise<string | null> { return (await sizeOf(name)) > 0 ? at(name) : null; }
export const drop = (name: string): Promise<void> => Files().deleteAsync(at(name), { idempotent: true });

export async function pick(many: boolean): Promise<Picked[]> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const got = many ? await File.pickFileAsync({ multipleFiles: true, mimeTypes: ['audio/*'] }) : await File.pickFileAsync({ mimeTypes: ['audio/*'] });
  if (got.canceled) return [];
  return [got.result].flat().map((f) => ({
    name: f.name,
    take: async (as) => {
      const F = Files();
      await folder();
      await F.deleteAsync(at(as), { idempotent: true });
      await F.copyAsync({ from: f.uri, to: at(as) });
      const text = await F.readAsStringAsync(at(as), { encoding: 'base64', position: 0, length: HEAD }).then(atob).catch(() => '');
      return { size: await sizeOf(as), head: Uint8Array.from(text, (c) => c.charCodeAt(0)) };
    },
  }));
}
