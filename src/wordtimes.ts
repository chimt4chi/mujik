/**
 * When each word of a song is sung. LRCLib keeps that in a "lyricsfile" (YAML) for songs that somebody has timed word by word. Used by the
 * app and by the server (verome-api/src/routes/info.ts), which only passes on what is needed: the file is many times larger.
 */
/** One line: its text, and in hundredths of a second when it starts, how long it lasts (0: not known), and when each word starts after that. */
export type TimedLine = [text: string, ...times: number[]];

const read = (x: string) => {
  const s = x.trim();
  if (s.startsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  if (s.startsWith('"')) { try { return String(JSON.parse(s)); } catch { return s.slice(1, -1); } }
  return s;
};
type Part = { text: string; at: number };
/** When each word of the line starts. A part may be less than a word ("ka" + "ra" + "oke ") or more than one. */
function wordStarts(parts: Part[], end: number): number[] {
  const out: number[] = [];
  let glued = false;
  parts.forEach(({ text, at }, i) => {
    const words = text.split(/\s+/).filter(Boolean), until = parts[i + 1]?.at ?? Math.max(end, at);
    words.forEach((_, k) => { if (k || !glued || /^\s/.test(text)) out.push(at + ((until - at) * k) / words.length); });
    glued = words.length ? !/\s$/.test(text) : false;
  });
  return out;
}

/** Reads just the lines and words out of the file; undefined when it has no word times. */
export function readTimed(file?: string | null): TimedLine[] | undefined {
  if (!file) return undefined;
  const out: TimedLine[] = [];
  let within = false, any = false, line: { text: string; start: number; end: number; parts: Part[] } | null = null;
  const close = () => {
    if (line && line.start >= 0 && line.text.trim()) {
      const { text, start, end, parts } = line, words = wordStarts(parts, end).map((at) => Math.max(0, at - start));
      any ||= words.length > 0;
      out.push([text.trim(), ...[start, Math.max(0, end - start), ...words].map((ms) => Math.round(ms / 10))]);
    }
    line = null;
  };
  for (const row of file.split(/\r?\n/)) {
    if (/^[a-z_]+:/.test(row)) { close(); within = row.startsWith('lines:'); continue; }
    if (!within) continue;
    const own = /^- text:(.*)$/.exec(row), part = /^ {2,}- text:(.*)$/.exec(row), ms = /^( +)(start|end)_ms: *(\d+)/.exec(row);
    if (/^- /.test(row)) { close(); line = { text: own ? read(own[1]) : '', start: -1, end: 0, parts: [] }; }
    if (!line) continue;
    if (part) line.parts.push({ text: read(part[1]), at: Math.max(0, line.start) });
    else if (ms && ms[1].length === 2) { if (ms[2] === 'start') line.start = Number(ms[3]); else line.end = Number(ms[3]); }
    else if (ms && ms[2] === 'start' && line.parts.length) line.parts[line.parts.length - 1].at = Number(ms[3]);
  }
  close();
  return any ? out : undefined;
}

const startsOf = (lrc: string) => lrc.split(/\r?\n/).flatMap((row) => { const m = /^\s*\[(\d+):(\d+(?:\.\d+)?)\]\s*\S/.exec(row); return m ? [Number(m[1]) * 60 + Number(m[2])] : []; });
/** The words however they are spelt: "Uff Teri Adaa" = "Uff teri ada". */
const spelt = (lrc: string) => lrc.replace(/\[[^\]]*\]/g, ' ').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u)
  .map((x) => x.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v').replace(/(.)\1+/g, '$1')).filter(Boolean);
/** Two versions with (nearly) the same words, whose lines usually start together: how far apart, in seconds. Infinity when they are not. */
export function wordingApart(a?: string | null, b?: string | null): number {
  const x = startsOf(a ?? ''), y = startsOf(b ?? ''), p = spelt(a ?? ''), q = spelt(b ?? '');
  if (x.length < 6 || y.length < 6) return Infinity;
  const left = new Map<string, number>();
  for (const v of p) left.set(v, (left.get(v) ?? 0) + 1);
  let both = 0;
  for (const v of q) { const n = left.get(v) ?? 0; if (n) { both++; left.set(v, n - 1); } }
  if ((2 * both) / (p.length + q.length) < 0.7) return Infinity;
  const [few, many] = x.length <= y.length ? [x, y] : [y, x]; // some break one line into two
  const gaps = few.map((t) => Math.min(...many.map((u) => Math.abs(u - t)))).sort((m, n) => m - n), gap = gaps[gaps.length >> 1];
  return gap <= 0.75 ? gap : Infinity;
}
/**
 * Whether two versions are timed for the same recording: nearly all of their lines start together, whatever letters they are written in, or
 * their words are the same and most lines start about together (people break lines in different places). Tells songs apart that share a name.
 */
export function sameTiming(a?: string | null, b?: string | null): boolean {
  const x = startsOf(a ?? ''), y = startsOf(b ?? '');
  const share = (p: number[], q: number[]) => p.filter((t) => q.some((u) => Math.abs(t - u) <= 0.5)).length / p.length;
  return (x.length > 5 && y.length > 5 && Math.min(share(x, y), share(y, x)) >= 0.7) || wordingApart(a, b) < Infinity;
}
