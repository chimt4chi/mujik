/**
 * Listening in a browser and in the desktop app. (ears.ts: on phones and TVs.)
 *
 * Words come from the browser's own recogniser where it has one that works. Chrome and Edge on a computer let the app record at the
 * same time, so somebody who hums instead of speaking need not do it twice. Elsewhere (Firefox, the desktop app) the recording is all
 * there is, and the server writes down the words.
 */
import { Clip, Ending, Heard, Listening, Trouble, Way, inTime, sendSound, wordsOf } from './hearing';
import { isTV } from './tv';

type Recogniser = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void; onresult: ((e: any) => void) | null; onerror: ((e: any) => void) | null; onend: (() => void) | null };
const HERE = typeof window !== 'undefined' && typeof navigator !== 'undefined'; // not while the site is being built
const agent = HERE ? navigator.userAgent : '';
const DESKTOP_APP = /Electron\//.test(agent);
const Own: (new () => Recogniser) | undefined = HERE && !DESKTOP_APP ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : undefined;
const RECORDS = HERE && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
/** One microphone for both, without one of them going deaf. */
const TOGETHER = RECORDS && /Chrome\//.test(agent) && !/Mobile|Android/.test(agent);
export const HEARS = isTV ? !!Own : !!Own || RECORDS;
export const HUMS = RECORDS && !isTV;

let deaf = false; // the browser has a recogniser that never answers (Brave)
let shared: AudioContext | null = null;
/** Called from a press: browsers only let sound be measured after one. */
export const warmUp = (): void => {
  if (!RECORDS) return;
  try { shared ??= new AudioContext(); void shared.resume(); } catch { /* the waves stay flat */ }
};

const troubleOf = (e: unknown): Trouble => (/NotAllowed|Security/.test((e as Error)?.name) ? 'denied' : 'none');

/** Records until somebody has finished; `ends`: decides that by itself. */
function recorder(way: Way, ends: boolean) {
  let stream: MediaStream | null = null, media: MediaRecorder | null = null, timer = 0, over = false, finish!: () => void;
  const ending = new Ending(way.hum), parts: Blob[] = [], finished = new Promise<void>((r) => { finish = r; });
  const close = () => { clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  const stop = () => { if (over) return; over = true; if (media && media.state !== 'inactive') media.stop(); else { close(); finish(); } };
  return {
    stop, finished,
    async start() {
      // cleaning up the sound would take humming for noise
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
      if (over) return close();
      warmUp();
      const ctx = shared!, ear = ctx.createAnalyser(), data = new Float32Array(ear.fftSize = 2048);
      ctx.createMediaStreamSource(stream).connect(ear);
      media = new MediaRecorder(stream);
      media.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      media.onstop = () => { close(); finish(); };
      media.start();
      timer = window.setInterval(() => {
        ear.getFloatTimeDomainData(data);
        const loud = Math.sqrt(data.reduce((n, x) => n + x * x, 0) / data.length), level = Math.min(1, loud * 7);
        way.onLevel(level);
        if (ending.next(level) && ends) stop();
      }, 100);
    },
    clip: (): Clip => ({ tune: ending.tune, send: async (path) => sendSound(path, await wav(new Blob(parts, { type: media?.mimeType })), 'audio/wav') }),
  };
}

/** Browsers record in different formats; everybody reads this one. 16 kHz, one channel: about 30 KB a second. */
async function wav(sound: Blob): Promise<Blob> {
  const RATE = 16000, whole = await shared!.decodeAudioData(await sound.arrayBuffer());
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(whole.duration * RATE)), RATE), from = off.createBufferSource();
  from.buffer = whole; from.connect(off.destination); from.start();
  const x = (await off.startRendering()).getChannelData(0), out = new DataView(new ArrayBuffer(44 + x.length * 2));
  const word = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); out.setUint32(4, 36 + x.length * 2, true); word(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
  out.setUint32(24, RATE, true); out.setUint32(28, RATE * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); word(36, 'data'); out.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true);
  return new Blob([out.buffer], { type: 'audio/wav' });
}

export function listen(way: Way): Listening {
  const useOwn = !way.hum && !!Own && !deaf;
  let rec = RECORDS && (!useOwn || TOGETHER) ? recorder(way, !useOwn) : null;
  let own: Recogniser | null = null, gone = false;
  const run = async (): Promise<Heard> => {
    if (rec) try { await rec.start(); } catch (e) { rec.stop(); if (!useOwn) return { words: '', trouble: troubleOf(e) }; }
    if (gone) return { words: '' };
    if (!useOwn) {
      await rec!.finished;
      const clip = rec!.clip();
      return gone ? { words: '' } : way.hum ? { words: '', clip, sound: clip.tune > 1 } : wordsOf(clip);
    }
    let words = '', error = '';
    await new Promise<void>((end) => {
      const it = own = new Own!(), calm = inTime(() => it.stop(), () => { it.abort(); end(); });
      it.lang = way.lang; it.interimResults = true; it.continuous = false; it.maxAlternatives = 1;
      it.onresult = (e) => { words = Array.from(e.results as ArrayLike<any>, (r) => r[0].transcript).join(' ').trim(); way.onWords(words); };
      it.onerror = (e) => { error = e.error; };
      it.onend = () => { calm(); end(); };
      it.start();
    });
    if (gone) { rec?.stop(); return { words: '' }; }
    if (!words && RECORDS && /^(network|service-not-allowed|language-not-supported)$/.test(error)) {
      // no recogniser after all (Brave; a site on an iPhone's Home Screen): goes on with what has been recorded since, or begins to
      deaf = true;
      if (rec) await nextPause(rec); else { rec = recorder(way, true); await rec.start(); await rec.finished; }
      return gone ? { words: '' } : wordsOf(rec.clip());
    }
    rec?.stop(); await rec?.finished;
    const clip = rec?.clip();
    return { words, clip, sound: (clip?.tune ?? 0) > 1, trouble: words ? undefined : error === 'not-allowed' ? 'denied' : error === 'network' ? 'offline' : /^(service-not-allowed|language-not-supported|audio-capture)$/.test(error) ? 'none' : undefined };
  };
  return {
    done: run().catch((e): Heard => { rec?.stop(); return { words: '', trouble: troubleOf(e) }; }),
    stop: () => { own?.stop(); if (!useOwn || deaf) rec?.stop(); },
    cancel: () => { gone = true; own?.abort(); rec?.stop(); },
  };
}
/** Until the recording holds something that was said, and a moment longer. */
async function nextPause(rec: ReturnType<typeof recorder>): Promise<void> {
  for (let i = 0, last = -1, same = 0; i < 100 && same < 14; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const { tune } = rec.clip();
    same = tune > 0.3 && tune === last ? same + 1 : 0; last = tune;
  }
  rec.stop(); await rec.finished;
}
