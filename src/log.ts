/**
 * What the app did last, kept on the device: errors, how playback went, which pages were opened. It goes along with a bug report, and
 * with the log of a crash. No addresses, sign-ins or search words; lines about songs are marked and only go along with a report.
 */
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

type Line = { at: number; text: string; song?: boolean; times: number };
const lines: Line[] = [], began = Date.now();
export type Crash = { sig: string; text: string; log: string; at: number };

const clean = (s: string) => s
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]')
  .replace(/(https?:\/\/[^\s?#'")]+)[?#][^\s'")]*/g, '$1')
  .replace(/\bBearer\s+\S+/gi, 'Bearer […]')
  .replace(/\b(?=\w*\d)\w{40,}\b/g, '[…]')
  .slice(0, 400);

export function note(text: string, song?: boolean): void {
  const line = clean(text), last = lines[lines.length - 1];
  if (last?.text === line) { last.times++; last.at = Date.now(); return; }
  lines.push({ at: Date.now(), text: line, song, times: 1 });
  if (lines.length > 200) lines.splice(0, 50);
}
/** The last lines, each with the seconds since the app was opened. */
export function logText(songs: boolean, max = 120): string {
  return lines.filter((l) => songs || !l.song).slice(-max).map((l) => `${((l.at - began) / 1000).toFixed(1).padStart(7)}s  ${l.text}${l.times > 1 ? `  (${l.times} times)` : ''}`).join('\n');
}

/* ---------- crashes ---------- */
const KEY = 'mujik.crashes', OFF = 'mujik.crashlogs';
let sender: (() => void) | null = null;
/** Called when a crash was written down, to send it. */
export const onCrash = (f: () => void) => { sender = f; };
export const crashesOff = async () => (await AsyncStorage.getItem(OFF).catch(() => null)) === '0';
export const setCrashes = (on: boolean) => AsyncStorage.setItem(OFF, on ? '1' : '0').catch(() => {});
export async function takeCrashes(): Promise<Crash[]> {
  const kept = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]') as Crash[];
  if (kept.length) await AsyncStorage.removeItem(KEY);
  return kept;
}
const seen = new Set<string>();
/** Writes an error down that nothing in the app dealt with. */
export async function crash(e: unknown, where: string): Promise<void> {
  const err = e instanceof Error ? e : new Error(String(e)), stack = (err.stack || '').split('\n').slice(0, 14).join('\n');
  const at1 = /(?:at\s+)?([\w$.<>]+)(?:\s|@|$)/.exec(stack.split('\n').find((l) => /^\s*at |@/.test(l)) ?? '')?.[1] ?? '';
  const sig = clean(`${where}: ${err.message}`).replace(/\d+/g, '#').slice(0, 160) + (at1 ? ` in ${at1}` : '');
  note(`CRASH ${where}: ${err.message}`);
  if (seen.has(sig)) return;
  seen.add(sig);
  const kept = JSON.parse((await AsyncStorage.getItem(KEY).catch(() => null)) || '[]') as Crash[];
  kept.push({ sig, text: clean(`${where}: ${err.message}`), log: `${stack.split('\n').map(clean).join('\n')}\n\n${logText(false, 60)}`, at: Date.now() });
  await AsyncStorage.setItem(KEY, JSON.stringify(kept.slice(-5)));
  sender?.();
}

/* ---------- listening in ---------- */
const say = (a: unknown) => (typeof a === 'string' ? a : a instanceof Error ? a.message : typeof a === 'number' || typeof a === 'boolean' ? String(a) : '{…}');
if (!__DEV__) for (const kind of ['warn', 'error'] as const) {
  const old = console[kind].bind(console);
  console[kind] = (...a: unknown[]) => { try { note(`${kind}: ${a.map(say).join(' ')}`, a.some((x) => typeof x === 'string' && x.startsWith('[findAudio]'))); } catch { /* the message itself matters more */ } old(...a); };
}
AppState.addEventListener('change', (s) => note(s === 'active' ? 'app shown' : `app ${s}`));
if (Platform.OS === 'web') {
  if (typeof window !== 'undefined') {
    // other companies' scripts on the page (YouTube, statistics) are not ours to fix
    window.addEventListener('error', (e) => { if (e.error && (!e.filename || e.filename.includes('/_expo/'))) void crash(e.error, 'error').catch(() => {}); else note(`other script: ${e.message}`); });
    window.addEventListener('unhandledrejection', (e) => note(`unhandled: ${say(e.reason)}`));
    window.addEventListener('offline', () => note('no internet'));
    window.addEventListener('online', () => note('internet again'));
  }
} else if (!__DEV__) {
  const g = (globalThis as any).ErrorUtils, old = g?.getGlobalHandler?.();
  g?.setGlobalHandler?.((e: unknown, fatal?: boolean) => {
    // the app closes after a fatal one: write it down first
    const wait = new Promise((done) => setTimeout(done, 600));
    void Promise.race([crash(e, fatal ? 'fatal' : 'error').catch(() => {}), wait]).then(() => old?.(e, fatal));
  });
}
