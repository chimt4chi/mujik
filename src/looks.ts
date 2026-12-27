/** How the words of the line being sung move: the listener's choice, kept on the device. */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type Look = 'wave' | 'fill' | 'bounce' | 'word' | 'line';
/** by: what lights up one after another. high: how far it moves up (of the letters' size). grow: how large it gets meanwhile. */
type Move = { name: string; about: string; by: 'letter' | 'word' | 'line'; high: number; grow: number };
export const LOOKS: Record<Look, Move> = {
  wave: { name: 'Wave', about: 'A small wave runs through the word being sung', by: 'letter', high: 0.19, grow: 1 },
  fill: { name: 'Karaoke', about: 'Letters light up one by one, without moving', by: 'letter', high: 0, grow: 1 },
  bounce: { name: 'Bounce', about: 'Each word jumps up and grows as it is sung', by: 'word', high: 0.16, grow: 1.1 },
  word: { name: 'Word by word', about: 'Whole words light up, without moving', by: 'word', high: 0, grow: 1 },
  line: { name: 'Calm', about: 'The whole line lights up at once', by: 'line', high: 0, grow: 1 },
};
export const LOOK_KEYS = Object.keys(LOOKS) as Look[];

const KEY = 'mujik.lyricsLook', listeners = new Set<() => void>();
let look: Look = 'wave', picked = false;
const show = (v: Look) => { if (v !== look) { look = v; listeners.forEach((l) => l()); } };
export const setLook = (v: Look) => { picked = true; show(v); void AsyncStorage.setItem(KEY, v).catch(() => {}); };
export const useLook = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => look, () => look);
if (Platform.OS !== 'web' || typeof window !== 'undefined') { // not while the site is being built
  void AsyncStorage.getItem(KEY).then((v) => { if (!picked && v && v in LOOKS) show(v as Look); }).catch(() => {});
}
