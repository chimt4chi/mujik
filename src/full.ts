/** The full-screen player of wide windows: whether it is open, and whether anyone is there to see its buttons. */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { setVideoOpen } from './video';

const page = () => (typeof document === 'undefined' ? null : document);
let open = false;
const subs = new Set<() => void>();
const set = (v: boolean) => { if (v !== open) { open = v; subs.forEach((f) => f()); } };
export const useFull = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => open, () => false);

/** Fills the window, and the whole screen where the browser allows it. Called from a click or a key, which browsers insist on. */
export function openFull(closeLyrics: () => void) {
  const d = page(), start = () => { setVideoOpen(false); set(true); d?.documentElement.requestFullscreen?.().catch(() => {}); };
  // the lyrics may have the whole screen themselves, and give it back first
  const taken = !!d?.fullscreenElement;
  if (taken) d!.addEventListener('fullscreenchange', start, { once: true });
  closeLyrics();
  if (!taken) start();
}
export function closeFull() {
  set(false);
  const d = page();
  if (d?.fullscreenElement) d.exitFullscreen?.().catch(() => {});
}

/** True after `ms` without the mouse, a key or a tap. Always false where there is no page to watch, as in the Android app. */
export function useIdle(ms: number, on = true): boolean {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const d = page();
    if (!on || !d) return;
    let timer: ReturnType<typeof setTimeout>, x = -1, y = -1;
    // someone going through the buttons with Tab must not have them taken away
    const rest = () => { if (d.activeElement?.matches?.('[tabindex="0"]:focus-visible, input:focus')) wait(); else setIdle(true); };
    const wait = () => { clearTimeout(timer); timer = setTimeout(rest, ms); };
    const wake = () => { setIdle(false); wait(); };
    // browsers also report a move when something else moved under a mouse that lies still
    const moved = (e: MouseEvent) => { if (e.screenX === x && e.screenY === y) return; x = e.screenX; y = e.screenY; wake(); };
    wait();
    d.addEventListener('mousemove', moved);
    // a click, not the press before it: what is being pressed must not change under the finger
    const others = ['click', 'keydown', 'wheel'] as const;
    others.forEach((e) => d.addEventListener(e, wake, { passive: true }));
    return () => { clearTimeout(timer); d.removeEventListener('mousemove', moved); others.forEach((e) => d.removeEventListener(e, wake)); setIdle(false); };
  }, [on, ms]);
  return idle;
}

/** For something that shrinks once the mouse has been away from it for `ms`, and opens again only when the mouse comes to it (or when
 * someone starts going through the page with Tab). `on` goes on the thing itself. Never at rest where there is no mouse to watch. */
export function useRest(ms: number, on: boolean): [boolean, object] {
  const [rest, setRest] = useState(false), [over, setOver] = useState(false), [tabs, setTabs] = useState(0);
  useEffect(() => {
    const d = page();
    if (!d) return;
    const tab = (e: KeyboardEvent) => { if (e.key === 'Tab') { setRest(false); setTabs((n) => n + 1); } };
    d.addEventListener('keydown', tab);
    return () => d.removeEventListener('keydown', tab);
  }, []);
  useEffect(() => {
    if (!on || over || rest || !page()) return;
    const timer = setTimeout(() => setRest(true), ms);
    return () => clearTimeout(timer);
  }, [on, over, rest, tabs, ms]);
  return [rest && on, { onMouseEnter: () => { setOver(true); setRest(false); }, onMouseLeave: () => setOver(false) }];
}
