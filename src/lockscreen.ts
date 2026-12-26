import type { Track } from './api';

export type Shown = { track: Track | null; /** play was pressed */ on: boolean; /** it can be heard */ sounding: boolean; pos: number; dur: number };
export type Buttons = { press: (on: boolean) => void; next: () => void; prev: () => void; seek: (s: number) => void };

/** For the website and the desktop app (lockscreen.web.ts). The phone apps have lock screen controls of their own, see store.tsx. */
export function useLockScreen(_now: Shown, _buttons: Buttons) {}
export const pausedWhenAway = true;
