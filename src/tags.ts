/** The title, artist and album written inside a music file: MP3 (ID3), M4A and FLAC. Otherwise they come from its name, "Artist - Title.mp3". */
export type Tags = { title: string; artist: string; album: string };

const utf8 = (b: Uint8Array) => { let s = ''; for (const c of b) s += '%' + c.toString(16).padStart(2, '0'); try { return decodeURIComponent(s); } catch { return latin(b); } };
const latin = (b: Uint8Array) => String.fromCharCode(...b);
const utf16 = (b: Uint8Array, big: boolean) => { let s = ''; for (let i = 0; i + 1 < b.length; i += 2) s += String.fromCharCode(big ? (b[i] << 8) | b[i + 1] : (b[i + 1] << 8) | b[i]); return s; };
const num = (b: Uint8Array, i: number) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const seven = (b: Uint8Array, i: number) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
const name = (b: Uint8Array, i: number) => latin(b.subarray(i, i + 4));
const clean = (s: string) => s.split('\0')[0].trim().slice(0, 200);

function id3(b: Uint8Array): Partial<Tags> {
  const out: Partial<Tags> = {}, v = b[3], end = Math.min(b.length, 10 + seven(b, 6));
  const want: Record<string, keyof Tags> = { TIT2: 'title', TPE1: 'artist', TALB: 'album' };
  let i = 10;
  if (b[5] & 0x40) i += v === 4 ? seven(b, 10) : num(b, 10) + 4;
  while (i + 10 <= end && b[i]) {
    const size = v === 4 ? seven(b, i + 4) : num(b, i + 4), key = want[name(b, i)], d = b.subarray(i + 11, Math.min(end, i + 10 + size)), kind = b[i + 10];
    if (key && size > 1) out[key] = clean(kind === 0 ? latin(d) : kind === 3 ? utf8(d) : kind === 2 ? utf16(d, true) : utf16(d.subarray(2), d[0] === 0xfe));
    if (size <= 0) break;
    i += 10 + size;
  }
  return out;
}
/** Apple's format is boxes inside boxes: moov > udta > meta > ilst > ©nam > data. */
function m4a(b: Uint8Array): Partial<Tags> {
  const out: Partial<Tags> = {}, want: Record<string, keyof Tags> = { '\u00a9nam': 'title', '\u00a9ART': 'artist', '\u00a9alb': 'album' };
  const walk = (from: number, to: number) => {
    for (let i = from; i + 8 <= to;) {
      const size = num(b, i), kind = name(b, i + 4), end = Math.min(to, i + size);
      if (size < 8) return;
      if (kind === 'moov' || kind === 'udta' || kind === 'ilst') walk(i + 8, end);
      else if (kind === 'meta') walk(i + 12, end);
      else if (want[kind] && name(b, i + 12) === 'data') out[want[kind]] = clean(utf8(b.subarray(i + 24, end)));
      i += size;
    }
  };
  walk(0, b.length);
  return out;
}
function flac(b: Uint8Array): Partial<Tags> {
  const out: Partial<Tags> = {}, le = (i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  for (let i = 4; i + 4 < b.length;) {
    const size = (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3], last = b[i] & 0x80;
    if ((b[i] & 0x7f) === 4) {
      let p = i + 8 + le(i + 4), n = le(p);
      for (p += 4; n-- > 0 && p + 4 < b.length;) {
        const [, k, v] = /^(\w+)=([\s\S]*)$/.exec(utf8(b.subarray(p + 4, p + 4 + le(p)))) ?? [], key = k?.toLowerCase();
        if (key === 'title' || key === 'artist' || key === 'album') out[key] ??= clean(v);
        p += 4 + le(p);
      }
      return out;
    }
    if (last) break;
    i += 4 + size;
  }
  return out;
}

export function tagsOf(head: Uint8Array, file: string): Tags {
  let in_: Partial<Tags> = {};
  try { in_ = latin(head.subarray(0, 3)) === 'ID3' ? id3(head) : name(head, 4) === 'ftyp' ? m4a(head) : name(head, 0) === 'fLaC' ? flac(head) : {}; } catch { /* damaged: its name has to do */ }
  const plain = file.replace(/\.\w{2,5}$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.\-]+(?=\S)/, '').trim();
  const [, by, song] = /^(.+?)\s+[-–—]\s+(.+)$/.exec(plain) ?? [];
  return { title: in_.title || song || plain || 'Untitled', artist: in_.artist || (in_.title ? '' : by) || 'Unknown artist', album: in_.album || '' };
}
