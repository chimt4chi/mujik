/** What both ways of listening have in common (ears.ts on phones and TVs, ears.web.ts in a browser and the desktop app). */
import { API_BASE } from './config';
import { authHeaders } from './auth';

/** Why nothing was heard. 'update': this installed app is too old for the microphone. */
export type Trouble = 'denied' | 'none' | 'update' | 'offline';
/** A recording, ready to be sent. `tune`: how many seconds of it are not silence. */
export type Clip = { tune: number; send: (path: string) => Promise<any> };
export type Heard = { words: string; clip?: Clip; trouble?: Trouble; /** there was a sound, though no words */ sound?: boolean };
export type Way = {
  /** record a tune instead of waiting for words */ hum: boolean; lang: string;
  onWords: (words: string) => void; /** 0 to 1, about ten times a second */ onLevel: (level: number) => void;
};
export type Listening = { done: Promise<Heard>; /** that was all */ stop: () => void; /** never mind */ cancel: () => void };

export const HUM_SECONDS = 12;
const TICK = 0.1;
/** Follows how loud it is and tells when somebody has finished: after a pause, or when nothing comes at all. */
export class Ending {
  private floor = 0.3;
  private quiet = 0;
  private at = 0;
  tune = 0;
  constructor(private hum: boolean) {}
  /** One more tenth of a second. True: that was all. */
  next(level: number): boolean {
    this.at += TICK;
    this.floor = level < this.floor ? level : this.floor + (level - this.floor) * 0.01; // the room's own noise
    const loud = level > Math.max(0.12, this.floor + 0.1);
    if (loud) { this.tune += TICK; this.quiet = 0; } else this.quiet += TICK;
    if (this.at >= (this.hum ? HUM_SECONDS : 14)) return true;
    if (this.tune < 0.3) return this.at > 7;
    return this.hum ? this.tune >= 5 && this.quiet > 2.2 : this.quiet > 1.4;
  }
}
/** Recognisers can go on for ever where it is noisy: ends one that does, gently and then for good. Returns what calls that off. */
export const inTime = (stop: () => void, giveUp: () => void): (() => void) => {
  const a = setTimeout(stop, 15_000), b = setTimeout(giveUp, 19_000);
  return () => { clearTimeout(a); clearTimeout(b); };
};
/** Loudness in decibels (0 is the loudest) as 0 to 1. */
export const levelOf = (db: number | undefined) => Math.max(0, Math.min(1, ((db ?? -160) + 52) / 44));

export async function sendSound(path: string, body: Blob, type: string): Promise<any> {
  const r = await fetch(`${API_BASE}${path}`, { method: 'POST', headers: { 'Content-Type': type, ...authHeaders() }, body });
  return r.ok ? r.json() : { down: true };
}
/** Leaves the words to the server, on devices that cannot write down speech themselves. */
export async function wordsOf(clip: Clip): Promise<Heard> {
  if (clip.tune < 0.3) return { words: '', clip };
  const r = await clip.send('/api/voice/words').catch(() => null);
  return typeof r?.words === 'string' ? { words: r.words, clip, sound: true } : { words: '', clip, sound: true, trouble: r?.off ? 'none' : 'offline' };
}
