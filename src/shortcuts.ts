/**
 * Keyboard shortcuts, the same everywhere: the website, the desktop app, and Android phones, tablets and TVs with a keyboard.
 * In a browser they come from the page; on Android from MainActivity (see plugins/withKeys.js). A key is named like 'ctrl+k'.
 */
import { useEffect, useRef } from 'react';
import { DeviceEventEmitter, Platform } from 'react-native';
import { shown } from './position';

export type Act = 'toggle' | 'next' | 'prev' | 'forward' | 'back' | 'forward5' | 'back5' | 'louder' | 'quieter' | 'mute' | 'shuffle' | 'repeat'
  | 'like' | 'search' | 'lyrics' | 'queue' | 'video' | 'home' | 'liked' | 'playlists' | 'talk' | 'help' | 'close' | 'full';

const ACTS: Record<string, Act> = {
  ' ': 'toggle', k: 'toggle', 'ctrl+arrowright': 'next', n: 'next', 'ctrl+arrowleft': 'prev', p: 'prev',
  'shift+arrowright': 'forward', 'shift+arrowleft': 'back', arrowright: 'forward5', arrowleft: 'back5', arrowup: 'louder', arrowdown: 'quieter',
  m: 'mute', s: 'shuffle', r: 'repeat', f: 'like', '/': 'search', 'ctrl+k': 'search', l: 'lyrics', q: 'queue', v: 'video',
  video: 'video', 1: 'home', 2: 'search', 3: 'liked', 4: 'playlists', t: 'talk', e: 'full', '?': 'help', escape: 'close',
};
export const actFor = (key: string): Act | undefined => ACTS[key];
/** What the help window lists. */
export const HELP: [string, [string, string[]][]][] = [
  ['Playing', [['Play or pause', ['Space']], ['Next song', ['Ctrl', '→']], ['Previous song', ['Ctrl', '←']], ['Skip 5 seconds', ['←', '→']], ['Skip 10 seconds', ['Shift', '← →']], ['Volume', ['↑', '↓']], ['Mute', ['M']], ['Shuffle', ['S']], ['Repeat', ['R']], ['Like this song', ['F']]]],
  ['Going places', [['Search', ['Ctrl', 'K']], ['Search by voice', ['T']], ['Lyrics', ['L']], ['Queue', ['Q']], ['Full screen', ['E']], ['Video', ['V']], ['Home', ['1']], ['Liked songs', ['3']], ['Playlists', ['4']], ['Close what is open', ['Esc']], ['These shortcuts', ['?']]]],
];

/** The same for a phone. */
export const TOUCH: typeof HELP = [
  ['A song in a list', [['Add it to the queue', ['Swipe right']], ['Like it', ['Swipe left']], ['Everything else', ['Hold']]]],
  ['The player', [['Next or previous song', ['Swipe the cover']], ['The same from any page', ['Swipe the bar']], ['Close the player', ['Swipe down']]]],
  ['Going places', [['Start typing a search', ['Tap Search twice']], ['Search by voice', ['Hold Search']], ['Back to the top of Home', ['Tap Home twice']], ...(Platform.OS === 'ios' ? [] : [['Straight to a page', ['Hold the app icon']] as [string, string[]]])]],
];

/** The ones that only need the player. False for any other. */
export function playerAct(a: Act, c: {
  duration: number; volume: number; current: any; seek: (s: number) => void; setVolume: (v: number) => void;
  togglePlay: () => void; next: () => void; prev: () => void; toggleShuffle: () => void; cycleRepeat: () => void; toggleFav: (t: any) => void;
}): boolean {
  const by = (d: number) => { if (c.duration > 0) c.seek(Math.max(0, Math.min(c.duration - 1, shown.get() + d))); };
  if (a === 'toggle') c.togglePlay();
  else if (a === 'next') c.next();
  else if (a === 'prev') c.prev();
  else if (a === 'forward') by(10);
  else if (a === 'back') by(-10);
  else if (a === 'forward5') by(5);
  else if (a === 'back5') by(-5);
  else if (a === 'louder') c.setVolume(Math.min(1, c.volume + 0.05));
  else if (a === 'quieter') c.setVolume(Math.max(0, c.volume - 0.05));
  else if (a === 'mute') c.setVolume(c.volume === 0 ? 1 : 0);
  else if (a === 'shuffle') c.toggleShuffle();
  else if (a === 'repeat') c.cycleRepeat();
  else if (a === 'like') { if (c.current) c.toggleFav(c.current); }
  else return false;
  return true;
}

const HOLD = /^(shift\+)?arrow|^backspace$/; // held down, these go on; the others count once
const listeners: ((key: string) => boolean | void)[] = [];
/** Does what the key does, wherever the app is. */
export const press = (key: string) => [...listeners].reverse().some((f) => f(key));
function listen(): () => void {
  if (Platform.OS !== 'web') {
    const sub = DeviceEventEmitter.addListener('mujikKey', (key: string) => { press(key); });
    return () => sub.remove();
  }
  const onKey = (e: KeyboardEvent) => {
    if (!e.key || e.altKey || e.isComposing) return;
    const t = e.target as HTMLElement | null;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
      if (k === 'escape') t.blur();
      // in a text box every other key types, and Ctrl+arrow moves word by word
      if (!(mod && k === 'k')) return;
    }
    // reached with Tab, a button is pressed with Space; one that was clicked before is not pressed again
    if (k === ' ' && t?.matches?.('[tabindex="0"]:focus-visible, button:focus-visible')) return;
    const key = (mod ? 'ctrl+' : '') + (e.shiftKey && k.startsWith('arrow') ? 'shift+' : '') + k;
    if (e.repeat && !HOLD.test(key)) { if (actFor(key)) e.preventDefault(); return; }
    if (press(key)) { e.preventDefault(); e.stopPropagation(); }
  };
  document.addEventListener('keydown', onKey, true);
  return () => document.removeEventListener('keydown', onKey, true);
}
let stop: (() => void) | null = null;
/** Newest listener first; one that returns true keeps the key. */
export function useKeys(fn: (key: string) => boolean | void, on = true) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => {
    if (!on) return;
    const h = (key: string) => ref.current(key);
    listeners.push(h);
    stop ??= listen();
    return () => { listeners.splice(listeners.indexOf(h), 1); if (!listeners.length) { stop?.(); stop = null; } };
  }, [on]);
}
