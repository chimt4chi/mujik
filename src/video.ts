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
export const setVideoReady = (v: boolean) => { if (v !== ready) { ready = v; tell(); } };
export const useVideoReady = () => useSyncExternalStore(subscribe, () => open && ready, () => false);

/** The cover, made small, over the middle of the picture for the first seconds: YouTube shows its own pause sign there after every
 * start and no setting turns that off. */
let badge = '';
let badgeTimer: ReturnType<typeof setTimeout> | undefined;
export const showVideoBadge = (art: string) => {
  clearTimeout(badgeTimer);
  badge = art; tell();
  badgeTimer = setTimeout(() => { badge = ''; tell(); }, 3800);
};
export const useVideoBadge = () => useSyncExternalStore(subscribe, () => badge, () => '');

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
