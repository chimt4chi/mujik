/** Sending bug reports and crash logs. What cannot be sent now waits on the device. */
import { Dimensions, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authFetch } from './auth';
import { crashesOff, logText, onCrash, takeCrashes } from './log';
import { isTV } from './tv';
import { updateLabel } from './updates';

const version = require('../version.json').version as string;
type Outgoing = { kind: 'report' | 'crash'; sig?: string; area?: string; text: string; log: string; version: string; platform: string };
export type MyReport = { id: string; area: string; text: string; status: 'open' | 'fixed' | 'dismissed'; fixedIn: string | null; at: number };

export function platformText(): string {
  const { width, height } = Dimensions.get('window'), size = `${Math.round(width)}×${Math.round(height)}`;
  if (Platform.OS !== 'web') return `${isTV ? 'TV, ' : ''}${Platform.OS} ${Platform.Version}, ${size}, ${updateLabel()}`;
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, app = /Electron\/[\d.]+/.exec(ua)?.[0], browser = /(Firefox|Edg|OPR|Chrome|Version)\/[\d.]+/.exec(ua)?.[0];
  return `${isTV ? 'TV, ' : ''}${app ? 'desktop app' : 'website'}, ${['Windows', 'Android', 'iPhone', 'iPad', 'Mac OS', 'Linux'].find((x) => ua.includes(x)) ?? ''}, ${app ?? browser ?? ''}, ${size}`;
}

const WAITING = 'mujik.reports';
async function post(r: Outgoing) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    return await authFetch('/api/me/reports', { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) });
  } finally { clearTimeout(timer); }
}
async function deliver(r: Outgoing): Promise<'sent' | 'later' | 'refused'> {
  try { const a = await post(r); return a.ok ? 'sent' : a.status < 500 && a.status !== 401 ? 'refused' : 'later'; } catch { return 'later'; }
}
async function keep(r: Outgoing[]) {
  const had = JSON.parse((await AsyncStorage.getItem(WAITING).catch(() => null)) || '[]') as Outgoing[];
  await AsyncStorage.setItem(WAITING, JSON.stringify([...had, ...r].slice(-10)));
}
const pending = new Map<string, Promise<'sent' | 'later' | 'refused'>>();
export function sendReport(area: string, text: string) {
  const key = JSON.stringify([area, text]);
  const existing = pending.get(key);
  if (existing) return existing;
  const request = submit(area, text).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
async function submit(area: string, text: string) {
  const r: Outgoing = { kind: 'report', area, text, log: logText(true), version, platform: platformText() }, how = await deliver(r);
  if (how === 'later') await keep([r]);
  return how;
}
export async function myReports(): Promise<MyReport[]> {
  const r = await authFetch('/api/me/reports');
  if (!r.ok) throw new Error(`reports ${r.status}`);
  return (await r.json()).reports;
}

let busy = false;
async function flush() {
  if (busy) return;
  busy = true;
  try {
    const waiting = JSON.parse((await AsyncStorage.getItem(WAITING)) || '[]') as Outgoing[];
    if (waiting.length) await AsyncStorage.removeItem(WAITING);
    const crashes = await takeCrashes();
    if (!(await crashesOff())) waiting.push(...crashes.map((c): Outgoing => ({ kind: 'crash', sig: c.sig, text: c.text, log: c.log, version, platform: platformText() })));
    const left: Outgoing[] = [];
    for (const r of waiting) if (left.length || (await deliver(r)) === 'later') left.push(r);
    if (left.length) await keep(left);
  } catch { /* next time */ } finally { busy = false; }
}
/** Sends what is waiting, now and whenever something breaks. */
export function startBugs(): void { onCrash(() => { void flush(); }); void flush(); }
