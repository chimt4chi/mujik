/** Whether the video is on screen. Songs already play through YouTube's own player; this only shows or hides it. */
import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const setVideoOpen = (v: boolean) => { if (v !== open) { open = v; listeners.forEach((l) => l()); } };
export const useVideoOpen = () => useSyncExternalStore(subscribe, () => open, () => open);

/** Where the player should sit, in window coordinates: the video screen measures itself and reports it here. */
export type Rect = { x: number; y: number; w: number; h: number };
let rect: Rect | null = null;
export const setVideoRect = (r: Rect | null) => {
  if (r && rect && r.x === rect.x && r.y === rect.y && r.w === rect.w && r.h === rect.h) return;
  rect = r; listeners.forEach((l) => l());
};
export const useVideoRect = () => useSyncExternalStore(subscribe, () => rect, () => rect);

/** Artwork laid over the player, or null. YouTube shows its title and play/pause button while a video is paused and for a
 * few seconds after it starts or jumps; no setting turns those off. */
let veil: string | null = null;
export const setVideoVeil = (v: string | null) => { if (v !== veil) { veil = v; listeners.forEach((l) => l()); } };
export const useVideoVeil = () => useSyncExternalStore(subscribe, () => veil, () => veil);
