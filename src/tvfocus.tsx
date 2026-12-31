/**
 * Moving around with a remote. On Android the system itself moves the focus between buttons and scrolls them into view, which is
 * the cheapest way there is; in a TV's browser the same is done here for the arrow keys. Only the button that gains the focus and
 * the one that loses it are drawn again.
 */
import React, { useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter, Platform, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { d } from './tv';
import { remoteUsed } from './quiet';
import { C } from './ui';

export type Key = 'left' | 'right' | 'up' | 'down' | 'play' | 'pause' | 'playPause' | 'next' | 'previous' | 'forward' | 'rewind' | 'info' | Color;
type Color = 'red' | 'green' | 'yellow' | 'blue';
const COLORS = ['red', 'green', 'yellow', 'blue'];
const keyHandlers: ((k: Key) => boolean | void)[] = [];
/** Remote buttons, newest listener first; one that returns true keeps the press (in a browser) from also moving the focus. */
export function useRemote(fn: (k: Key) => boolean | void, on = true) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => {
    if (!on) return;
    const h = (k: Key) => ref.current(k);
    keyHandlers.push(h);
    return () => { keyHandlers.splice(keyHandlers.indexOf(h), 1); };
  }, [on]);
}
const press = (k: Key) => [...keyHandlers].reverse().some((h) => h(k));

/** Starts listening to the remote; returns the way to stop. */
export function listenToRemote(): () => void {
  if (Platform.OS !== 'web') {
    // Play, pause and next are not handled here: Android gives them to the app's media session (see store.tsx), which would act twice.
    const sub = DeviceEventEmitter.addListener('onHWKeyEvent', (e: { eventType: string; eventKeyAction: number }) => {
      if (e.eventKeyAction !== 0) return;
      const k = ({ left: 'left', right: 'right', up: 'up', down: 'down', channelUp: 'next', channelDown: 'previous', fastForward: 'forward', rewind: 'rewind', info: 'info' } as Record<string, Key>)[e.eventType];
      if (k) press(k);
    });
    const colors = DeviceEventEmitter.addListener('mujikKey', (k: string) => { if (COLORS.includes(k)) press(k as Color); });
    return () => { sub.remove(); colors.remove(); };
  }
  // LG and Samsung remotes only have key numbers
  const CODES: Record<number, Key> = { 37: 'left', 38: 'up', 39: 'right', 40: 'down', 415: 'play', 19: 'pause', 10252: 'playPause', 179: 'playPause', 417: 'forward', 176: 'next', 412: 'rewind', 177: 'previous', 33: 'next', 34: 'previous', 427: 'next', 428: 'previous', 403: 'red', 404: 'green', 405: 'yellow', 406: 'blue', 457: 'info' };
  const onKey = (e: KeyboardEvent) => {
    if (e.keyCode === 461 || e.keyCode === 10009 || e.keyCode === 27) { e.preventDefault(); window.history.back(); return; }
    const k = CODES[e.keyCode];
    if (!k) return;
    e.preventDefault();
    if (!press(k) && (k === 'left' || k === 'right' || k === 'up' || k === 'down')) moveFocus(k);
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}

/** Browser only: the nearest button in that direction gets the focus. */
function moveFocus(k: 'left' | 'right' | 'up' | 'down') {
  const all = [...document.querySelectorAll<HTMLElement>('[tabindex="0"]')];
  const from = document.activeElement as HTMLElement | null;
  if (!from || !all.includes(from)) { all.find((x) => x.offsetParent)?.focus(); return; }
  const a = from.getBoundingClientRect(), side = k === 'left' || k === 'right';
  let best: HTMLElement | null = null, score = Infinity;
  for (const el of all) {
    if (el === from) continue;
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    const ahead = k === 'right' ? b.left - a.right : k === 'left' ? a.left - b.right : k === 'down' ? b.top - a.bottom : a.top - b.bottom;
    if (ahead < -2) continue;
    // how far off the straight line it lies: nothing when the two overlap
    const off = side ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    if (side && off > 0) continue; // left and right stay in the row
    const centre = side ? Math.abs(b.top + b.bottom - a.top - a.bottom) / 2 : Math.abs(b.left - a.left);
    const sc = ahead * 3 + off * 4 + centre * 0.5;
    if (sc < score) { score = sc; best = el; }
  }
  best?.focus({ preventScroll: true });
  best?.scrollIntoView({ block: 'center', inline: 'nearest' });
}

/** A button for the remote. Children that are not a function are not drawn again when the focus comes and goes. `grab`: takes the focus when it appears, or when this turns true. */
export function Focusable({ onPress, onFocus, onBlur, grab, label, id, style, focused, children }: {
  id?: string;
  onPress?: () => void; onFocus?: () => void; onBlur?: () => void; grab?: boolean; label?: string; style?: StyleProp<ViewStyle>;
  /** extra style while focused */ focused?: StyleProp<ViewStyle>; children?: React.ReactNode | ((on: boolean) => React.ReactNode);
}) {
  const [on, setOn] = useState(false);
  const [take, setTake] = useState(false);
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!grab && !take) return;
    // a moment later: a page that was hidden cannot take the focus until it has been laid out again
    const t = setTimeout(() => { setTake(!!grab); if (grab && Platform.OS === 'web') (ref.current as unknown as HTMLElement | null)?.focus(); }, grab ? 60 : 0);
    return () => clearTimeout(t);
  }, [grab, take]);
  return (
    <Pressable ref={ref} id={id} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      {...(Platform.OS === 'web' ? null : { hasTVPreferredFocus: take })}
      onFocus={() => { remoteUsed(); setOn(true); onFocus?.(); }} onBlur={() => { setOn(false); onBlur?.(); }}
      style={[{ borderWidth: d(2), borderColor: on ? C.text : 'transparent', borderRadius: d(10), outlineStyle: 'none' } as object, style, on && { borderColor: C.text }, on && focused]}>
      {typeof children === 'function' ? children(on) : children}
    </Pressable>
  );
}
