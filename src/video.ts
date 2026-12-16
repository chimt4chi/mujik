/** Whether the video is on screen. Songs already play through YouTube's own player; this only shows or hides it. */
import { useSyncExternalStore } from 'react';

let open = false;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const setVideoOpen = (v: boolean) => { if (v !== open) { open = v; listeners.forEach((l) => l()); } };
export const useVideoOpen = () => useSyncExternalStore(subscribe, () => open, () => open);
