/** Links to a song (the page behind them: verome-api/src/routes/share.ts), and the song of the link that the app was opened with. */
import { useSyncExternalStore } from 'react';
import { Linking, Platform } from 'react-native';
import { Track, audioNow } from './api';
import { API_BASE } from './config';
import { isTV } from './tv';

/** What a link says. `id`: a YouTube recording, "audius-…", or "find" for a song that has to be looked for by its names. */
export type Sent = { id: string; title: string; artist: string };
const web = Platform.OS === 'web';

/** The YouTube recording that is heard for a song, if there is one. */
export const heard = (t: Track): string => { const id = audioNow(t)?.yt ?? t.yt ?? t.id; return /^[\w-]{11}$/.test(id) ? id : ''; };
/** `short`: without the names, if it works without them (for the code on the TV, which is easier to scan then). */
export function songLink(t: Track, short?: boolean): string {
  const id = t.id.startsWith('audius:') ? t.id.replace(':', '-') : heard(t) || 'find';
  const word = (s: string) => encodeURIComponent(s.slice(0, 100)).replace(/%20/g, '+');
  return `${API_BASE}/song/${id}${short && id !== 'find' ? '' : `?t=${word(t.title)}&a=${word(t.artist)}`}`;
}
export function songIn(url?: string | null): Sent | null {
  const m = /\/song\/([\w-]{4,60})\/?(?:[?#]|$)|[?&]song=([\w-]{4,60})(?:[&#]|$)/.exec(url ?? '');
  if (!m) return null;
  const said = (k: string) => { try { return decodeURIComponent((new RegExp(`[?&]${k}=([^&#]*)`).exec(url!)?.[1] ?? '').replace(/\+/g, ' ')).trim().slice(0, 120); } catch { return ''; } };
  return { id: m[1] || m[2], title: said('t'), artist: said('a') };
}

let sent = web && typeof location !== 'undefined' ? songIn(location.href) : null;
const watching = new Set<() => void>();
const put = (s: Sent | null) => { sent = s; watching.forEach((f) => f()); };
if (!web && !isTV) {
  const enter = (url?: string | null) => { const s = songIn(url); if (s) put(s); };
  void Linking.getInitialURL().then(enter).catch(() => {});
  Linking.addEventListener('url', (e) => enter(e.url));
}
/** The song somebody sent, until the listener has decided about it. It waits while they sign in. */
export const useSent = (): Sent | null => useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, () => sent, () => null);
export function sentDone(): void {
  put(null);
  if (web && songIn(location.href)) history.replaceState(history.state, '', '/');
}
