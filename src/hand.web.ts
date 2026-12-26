/** Hands a link or a picture on from the browser: phones ask which app gets it, computers copy or save it. */
import type { Picture } from './draw';

/** 'both': the picture together with the link */
export type Way = 'both' | 'copy' | 'save' | 'link';
const browser = typeof navigator !== 'undefined' && typeof window !== 'undefined';
const touch = browser && !!window.matchMedia?.('(pointer: coarse)').matches && typeof navigator.share === 'function';
const files = (() => { try { return touch && !!navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }); } catch { return false; } })();
const copies = browser && typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
export const WAYS: Way[] = files ? ['both', 'link'] : copies ? ['copy', 'save', 'link'] : ['save', 'link'];

/** Whether the picture and the link can go out together. */
export const PAIRS = files;
export const LINK_LABEL = files ? 'Link only' : touch ? 'Share link' : 'Copy link';

/** Closing the phone's own window without choosing anything is not a failure. */
const shared = (what: Promise<void>) => what.then(() => '', (e) => { if (e?.name === 'AbortError') return ''; throw e; });

export async function handLink(title: string, artist: string, url: string): Promise<string> {
  if (touch) return shared(navigator.share({ title: artist ? `${title} · ${artist}` : title, url }));
  if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url);
  else throw new Error('no clipboard');
  return 'Copied';
}

export async function handPicture(way: Way, p: Picture, name: string, title: string, artist: string, url: string): Promise<string> {
  if (way === 'both') {
    // the link goes in the text: as a `url` next to a file, many apps drop it
    const what = { files: [new File([p.blob!], `${name}.png`, { type: 'image/png' })], text: `${artist ? `${title} · ${artist}` : title}\n${url}` };
    return shared(navigator.share(navigator.canShare(what) ? what : { files: what.files }));
  }
  if (way === 'copy') { await navigator.clipboard.write([new ClipboardItem({ 'image/png': p.blob! })]); return 'Copied'; }
  const a = document.createElement('a');
  a.href = p.uri; a.download = `${name}.png`;
  document.body.append(a); a.click(); a.remove();
  return 'Saved';
}
