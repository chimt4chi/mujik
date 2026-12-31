/**
 * The app's movements, in one place. Only fades, shifts and changes of size, which the graphics chip does without laying the page
 * out again; on phones they run outside the app's own code, in a browser the browser runs them. Nothing moves when the system asks
 * for less motion.
 */
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, Pressable, PressableProps, PressableStateCallbackType, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { LinearGradient, LinearGradientProps } from 'expo-linear-gradient';
import { isTV } from './tv';

const WEB = Platform.OS === 'web';

let swipedAt = 0;
/** In a browser the end of a swipe also counts as a click on what was swiped. */
const swipedNow = () => { swipedAt = Date.now(); };
export const justSwiped = () => Date.now() - swipedAt < 300;
/** Turns its content for as long as something is on its way. */
export function Turning({ on, children }: { on: boolean; children: React.ReactNode }) {
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on || still) return;
    turn.setValue(0);
    const a = Animated.loop(Animated.timing(turn, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: !WEB }));
    a.start();
    return () => { a.stop(); turn.setValue(0); };
  }, [on, turn]);
  return <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>{children}</Animated.View>;
}

const FAR = 60, FOLLOW = 0.6; // how far a finger has to go, and how much of that the content moves
/** Where the content is when letting go counts. */
export const SWIPED = FAR * FOLLOW;
/** Follows a finger sideways and reports a swipe; with `down`, also a downward one. The content springs back afterwards. */
export function useSwipe(on: { left?: () => void; right?: () => void; down?: () => void; /** it starts to follow */ begin?: () => void }) {
  const act = useRef(on);
  useEffect(() => { act.current = on; });
  const [x] = useState(() => new Animated.Value(0));
  const pan = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: !WEB }).start();
    // eslint-disable-next-line react-hooks/refs -- the handlers run on touch, never while rendering
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => (Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5 && !!(act.current.left || act.current.right))
        || (!!act.current.down && g.dy > 14 && g.dy > Math.abs(g.dx) * 1.5),
      onPanResponderGrant: () => act.current.begin?.(),
      onPanResponderMove: (_e, g) => { if (act.current.left) x.setValue(Math.max(-110, Math.min(110, g.dx * FOLLOW))); },
      onPanResponderRelease: (_e, g) => {
        if (Math.abs(g.dx) > 14) swipedNow();
        // far enough, or a quick flick
        const gone = (by: number, speed: number) => by > FAR || (by > 24 && speed > 0.5);
        if (act.current.down && gone(g.dy, g.vy) && g.dy > Math.abs(g.dx)) act.current.down();
        else if (gone(-g.dx, -g.vx)) act.current.left?.();
        else if (gone(g.dx, g.vx)) act.current.right?.();
        back();
      },
      onPanResponderTerminate: back,
    });
  }, [x]);
  return { x, handlers: pan.panHandlers };
}
let still = false;
/** The device asks for as little movement as possible. */
export const calm = () => still;
if (WEB) {
  const ask = typeof window === 'undefined' ? undefined : window.matchMedia?.('(prefers-reduced-motion: reduce)');
  still = !!ask?.matches;
  ask?.addEventListener?.('change', (e) => { still = e.matches; });
} else {
  AccessibilityInfo.isReduceMotionEnabled().then((v) => { still = v; }).catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => { still = v; });
}

/** Where something comes from (and goes back to), and how. */
type Move = { x?: number; y?: number; scale?: number; ms?: number; delay?: number; /** goes a little too far and settles */ spring?: boolean };
const SOFT = [0.22, 1, 0.36, 1] as const, SPRING = [0.34, 1.56, 0.64, 1] as const;

/** Plays the movement in when `on` turns true, and back, quicker, when it turns false. */
function useMove(on: boolean, { x = 0, y = 0, scale = 1, ms = 340, delay = 0, spring }: Move, gone?: () => void) {
  const ref = useRef<any>(null);
  const [v] = useState(() => new Animated.Value(still ? 1 : 0));
  useLayoutEffect(() => {
    const el = WEB ? ref.current : null;
    if (still || (WEB && !el?.animate)) { v.setValue(1); if (!on) gone?.(); return; }
    const curve = on && spring ? SPRING : SOFT, duration = on ? ms : ms * 0.55;
    if (el) {
      const far = { opacity: 0, transform: `translate(${x}px, ${y}px) scale(${scale})` }, near = { opacity: 1, transform: 'translate(0px, 0px) scale(1)' };
      const a = el.animate(on ? [far, near] : [near, far], { duration, delay: on ? delay : 0, easing: `cubic-bezier(${curve.join()})`, fill: on ? 'backwards' : 'both' });
      if (!on) a.onfinish = () => gone?.();
      return () => a.cancel();
    }
    const a = Animated.timing(v, { toValue: on ? 1 : 0, duration, delay: on ? delay : 0, easing: Easing.bezier(curve[0], curve[1], curve[2], curve[3]), useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !on) gone?.(); });
    return () => a.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the movement itself stays the same while something is on screen
  }, [on]);
  const [style] = useState(() => (WEB ? null : {
    opacity: v,
    transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [x, 0] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [y, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [scale, 1] }) }],
  }));
  return [ref, style] as const;
}

type Box = { style?: StyleProp<ViewStyle>; children?: React.ReactNode };
function Moving({ style, children, ...move }: Box & Move) {
  const [ref, moving] = useMove(true, move);
  return <Animated.View ref={ref} style={[style, moving]}>{children}</Animated.View>;
}
/** Fades in and rises as it appears. `i` is its place in a row or list, so that things arrive one after another. With another `key`
 * it plays again; `off` leaves it out. TVs only get what is marked `tv`. */
export function Enter({ i = 0, y = 14, off, tv, ...rest }: Box & Move & { i?: number; off?: boolean; tv?: boolean }) {
  const [skip] = useState(off || (isTV && !tv));
  if (skip) return <View style={rest.style}>{rest.children}</View>;
  return <Moving y={y} delay={Math.min(i, 9) * 38} {...rest} />;
}
/** Its content jumps in whenever `k` changes, though not the first time. */
export function Pop({ k, children }: { k: string | number | boolean; children: React.ReactNode }) {
  const [first] = useState(k);
  const [changed, setChanged] = useState(false);
  if (k !== first && !changed) setChanged(true);
  return <Enter key={String(k)} off={!changed} y={0} scale={0.4} ms={380} spring>{children}</Enter>;
}
/** There while `on`: comes in and goes out softly. */
export function Show({ on, style, children, ...move }: Box & Move & { on: boolean }) {
  const [here, setHere] = useState(on);
  if (on && !here) setHere(true);
  const [ref, moving] = useMove(on, move, () => setHere(false));
  if (!here) return null;
  return <Animated.View ref={ref} pointerEvents={on ? 'auto' : 'none'} style={[style, moving]}>{children}</Animated.View>;
}
/** A page that stays as it was while another one is in front, and arrives again each time it is opened. */
export function Pane({ on, children }: { on: boolean; children: React.ReactNode }) {
  const [ref, moving] = useMove(on, { y: 16, ms: 300 });
  return <Animated.View ref={ref} style={[{ flex: 1 }, !on && { display: 'none' }, moving]}>{children}</Animated.View>;
}

type PressStyle = StyleProp<ViewStyle> | ((state: PressableStateCallbackType & { hovered?: boolean }) => StyleProp<ViewStyle>);
type PressProps = Omit<PressableProps, 'style'> & { style?: PressStyle; /** how small it gets while pressed */ depth?: number };
const Squeezed = Animated.createAnimatedComponent(Pressable);
function PhonePress({ style, depth = 0.95, onPressIn, onPressOut, ...rest }: PressProps) {
  const [v] = useState(() => new Animated.Value(1));
  const to = (toValue: number) => { if (!still) Animated.spring(v, { toValue, speed: 45, bounciness: toValue === 1 ? 9 : 0, useNativeDriver: true }).start(); };
  return <Squeezed {...rest} onPressIn={(e) => { to(depth); onPressIn?.(e); }} onPressOut={(e) => { to(1); onPressOut?.(e); }}
    style={[typeof style === 'function' ? style({ pressed: false }) : style, { transform: [{ scale: v }] }]} />;
}
function WebPress({ style, depth = 0.95, ...rest }: PressProps) {
  return <Pressable {...rest} style={(state) => [{ transition: still ? undefined : 'transform 0.18s cubic-bezier(0.34,1.56,0.64,1), background-color 0.18s' } as object, typeof style === 'function' ? style(state) : style, state.pressed && { transform: [{ scale: depth }] }]} />;
}
/** A button that gives way a little under the finger. */
export const Press = WEB ? WebPress : PhonePress;

/** Grows a little while `on`: the cover under the remote's focus. */
export function Zoom({ on, children }: { on: boolean; children: React.ReactNode }) {
  const [v] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (WEB || still) return;
    const a = Animated.timing(v, { toValue: on ? 1.06 : 1, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [on, v]);
  return <Animated.View style={WEB ? ({ transform: [{ scale: on && !still ? 1.06 : 1 }], transition: 'transform 0.14s ease-out' } as object) : { transform: [{ scale: v }] }}>{children}</Animated.View>;
}

/** Runs a value from 0 to 1 once. */
function useOnce(ms: number, done: () => void) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.out(Easing.cubic), useNativeDriver: !WEB });
    a.start(({ finished }) => { if (finished) done(); });
    return () => a.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  }, []);
  return v;
}
const DOTS = ['#FFB547', '#FF6B5B', '#FF5D8F', '#B79CFF', '#FFB547', '#5CE0C0', '#FF6B5B', '#B79CFF'];
/** A few dots flying off, once; for a heart that has just been filled. */
export function Sparks({ size, done }: { size: number; done: () => void }) {
  const v = useOnce(560, done);
  if (still) return null;
  const out = v.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.35, -size * 1.15] }), small = v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1, 0] });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      {DOTS.map((c, i) => <Animated.View key={i} style={{ position: 'absolute', width: size * 0.2, height: size * 0.2, borderRadius: size * 0.1, backgroundColor: c, transform: [{ rotate: `${i * 45 + 12}deg` }, { translateY: out }, { scale: small }] }} />)}
    </View>
  );
}
/** One ring spreading from a round button, for the moment the music starts. */
export function Ring({ size, width = size, radius, color, done }: { size: number; width?: number; radius: number; color: string; done: () => void }) {
  const v = useOnce(620, done);
  if (still) return null;
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height: size, borderRadius: radius, borderWidth: 2.5, borderColor: color, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] }) }] }} />;
}

/** The highlight behind the chosen one of several buttons; it glides to the next one. `at`: where that button is. */
export function Glide({ at, style }: { at: { x: number; y: number; w: number; h: number } | undefined; style: StyleProp<ViewStyle> }) {
  const [x] = useState(() => new Animated.Value(at?.x ?? 0)), [y] = useState(() => new Animated.Value(at?.y ?? 0));
  const placed = useRef(false);
  const ax = at?.x, ay = at?.y;
  useEffect(() => {
    if (ax === undefined || ay === undefined) { placed.current = false; return; }
    if (!placed.current || still) { placed.current = true; x.setValue(ax); y.setValue(ay); return; }
    const go = (v: Animated.Value, toValue: number) => Animated.spring(v, { toValue, speed: 16, bounciness: 7, useNativeDriver: !WEB });
    const a = Animated.parallel([go(x, ax), go(y, ay)]);
    a.start();
    return () => a.stop();
  }, [ax, ay, x, y]);
  if (!at) return null;
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: at.w, height: at.h }, style, { transform: [{ translateX: x }, { translateY: y }] }]} />;
}

/** A gradient that melts into the next one instead of jumping when its colours change. */
export function Melt({ colors, style, children, ...rest }: LinearGradientProps) {
  const k = colors.join();
  const [now, setNow] = useState({ k, colors });
  const [old, setOld] = useState<{ k: string; colors: LinearGradientProps['colors'] } | null>(null);
  if (now.k !== k) { setOld(now); setNow({ k, colors }); }
  const layer = (l: { k: string; colors: LinearGradientProps['colors'] }) => (
    <Show key={l.k} on={l.k === now.k} ms={l.k === now.k ? 700 : 1100} style={StyleSheet.absoluteFill}><LinearGradient colors={l.colors} {...rest} style={{ flex: 1 }} /></Show>
  );
  return <View pointerEvents="box-none" style={style}><View pointerEvents="none" style={StyleSheet.absoluteFill}>{!!old && old.k !== now.k && layer(old)}{layer(now)}</View>{children}</View>;
}
