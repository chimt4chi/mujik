/** Whether the video is on screen. Songs already play through YouTube's own player; this only shows or hides it. */
import { useSyncExternalStore } from 'react';
import { Animated } from 'react-native';

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const tell = () => listeners.forEach((l) => l());

let open = false;
export const setVideoOpen = (v: boolean) => { if (v !== open) { open = v; tell(); } };
export const useVideoOpen = () => useSyncExternalStore(subscribe, () => open, () => open);

/** The video itself is running, rather than still loading or paused. Until then the cover stays in its place. */
let ready = false;
let started = 0;
let wanted = false; // to be shown, at once or when the button has gone
let reveal: ReturnType<typeof setTimeout> | undefined;
const setReady = (v: boolean) => { if (v !== ready) { ready = v; tell(); } };
export const hideVideo = () => { wanted = false; clearTimeout(reveal); setReady(false); };
export const useVideoReady = () => useSyncExternalStore(subscribe, () => open && ready, () => false);

/** YouTube shows its own play/pause button for the first seconds after every start and jump, and no setting turns that off. So the
 * cover stays until the button has gone. */
const BUTTON_MS = 4000;
export const videoStarted = () => { started = Date.now(); };
export const revealVideo = () => {
  wanted = true;
  clearTimeout(reveal);
  const wait = started + BUTTON_MS - Date.now();
  if (wait <= 0) { setReady(true); return; }
  setReady(false);
  reveal = setTimeout(() => setReady(true), wait);
};
/** A skip brings the button back before YouTube reports anything, so the cover does not wait for that. */
export const videoJumped = () => { videoStarted(); if (wanted) revealVideo(); };

/** Where the player should sit, in window coordinates, reported by the page that makes room for it. Nothing is drawn above `clip`. */
export type Rect = { x: number; y: number; w: number; h: number; clip?: number };
let rect: Rect | null = null;
export const setVideoRect = (r: Rect | null) => {
  if (r && rect && r.x === rect.x && r.y === rect.y && r.w === rect.w && r.h === rect.h && r.clip === rect.clip) return;
  rect = r; tell();
};
export const useVideoRect = () => useSyncExternalStore(subscribe, () => rect, () => rect);

/** How far the page under the video has been scrolled; the video moves along with it. */
export const videoScroll = new Animated.Value(0);

/** YouTube's player is made this much taller than its place, above and below. The picture still fills the place exactly, and the
 * title YouTube writes along the top edge for a few seconds after every start falls outside it. */
export const VIDEO_CROP = 64;

/** The full-screen phone player. It is part of the app's own window, since the video cannot be drawn over a separate one. */
let sheet = false;
export const setPlayerOpen = (v: boolean) => { if (v !== sheet) { sheet = v; tell(); } };
export const usePlayerOpen = () => useSyncExternalStore(subscribe, () => sheet, () => sheet);
