/**
 * A line of lyrics. The one being sung turns bright as a whole and a slow wave runs through its words, from the first to the last; the
 * others wait equally dim and still. Every word is a box of its own that only moves, so nothing wraps anew or changes size. The words that
 * carry the weight have a soft light around them while their line is sung.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Weights, wordsOf } from './meaning';
import { calm } from './motion';
import { usePick } from './store';
import { after } from './timers';

const WEB = Platform.OS === 'web';
const TEXT = '#FFFFFF', FONT = 'BricolageGrotesque_700Bold';
/** How bright a line is while it waits, and how long it takes to light up and to go dim again. */
const DIM = 0.4, IN = 320, OUT = 480;
/** One up and down of a word, how much later the next word follows, and how high it goes (of the letters' size). */
const WAVE = 2400, NEXT = 170, HIGH = 0.17;
/** Written from right to left. */
const leftwards = (x: string) => /[\u0590-\u08ff]/.test(x);
const PACKED = /[\u3040-\u30ff\u3400-\u9fff]/; // written without spaces

type Piece = { x: string; /** no space after it */ tight: boolean; heavy: 0 | 1 | 2 };
type Row = { pieces: Piece[]; size: number; line: number; on: boolean };
const styleOf = ({ size, line, on }: Row, { x, tight, heavy }: Piece): object => ({
  fontSize: size, lineHeight: line, fontFamily: FONT, letterSpacing: size * -0.017, color: TEXT, flexShrink: 1, [leftwards(x) ? 'marginLeft' : 'marginRight']: tight ? 0 : size * 0.25,
  // the light fades with its line; fading it by itself would paint the text anew for every frame
  ...(!heavy ? {} : WEB ? { textShadow: `0 0 ${heavy * 11}px rgba(255,255,255,${on ? 0.3 + heavy * 0.15 : 0})`, transition: `text-shadow 0s ${on ? 0 : OUT}ms` }
    : on ? { textShadowColor: `rgba(255,255,255,${0.3 + heavy * 0.15})`, textShadowRadius: heavy * 8, textShadowOffset: { width: 0, height: 0 } } : {}),
});
const rowOf = (pieces: Piece[]) => [st.words, leftwards(pieces[0]?.x ?? '') && ({ flexDirection: 'row-reverse' } as const)];

/** Browser: it moves the words by itself. They wait where they are while the song is paused, and settle when the line is over. */
function WebWave(row: Row) {
  const { pieces, size, on } = row, box = useRef<React.ComponentRef<typeof View>>(null), runs = useRef<Animation[]>([]);
  const playing = usePick((s) => s.playing);
  useEffect(() => {
    if (!on || calm()) return;
    const els = [...((box.current as unknown as HTMLElement | null)?.children ?? [])] as HTMLElement[], y = size * HIGH;
    runs.current = els.map((el, i) => el.animate(
      [{ transform: 'none', easing: 'ease-out' }, { transform: `translateY(${-y}px)`, easing: 'ease-in-out' }, { transform: `translateY(${y * 0.6}px)`, easing: 'ease-in' }, { transform: 'none' }],
      { duration: WAVE, delay: i * NEXT, iterations: Infinity }));
    return () => {
      const at = els.map((el) => getComputedStyle(el).transform);
      runs.current.forEach((a) => a.cancel());
      runs.current = [];
      els.forEach((el, i) => { if (at[i] !== 'none') el.animate([{ transform: at[i] }, { transform: 'none' }], { duration: OUT, easing: 'ease-out' }); });
    };
  }, [on, size, pieces]);
  useEffect(() => { runs.current.forEach((a) => { if (playing) a.play(); else a.pause(); }); }, [playing, on, size, pieces]);
  return <View ref={box} style={rowOf(pieces)}>{pieces.map((p, i) => <Text key={i} style={styleOf(row, p)}>{p.x}</Text>)}</View>;
}

/** Phone and TV: one clock for the line, which the system runs, and every word a little behind the one before. */
const STEPS = Array.from({ length: 17 }, (_, k) => k / 16);
function NativeWave(row: Row) {
  const { pieces, size, on } = row, playing = usePick((s) => s.playing);
  const [t] = useState(() => new Animated.Value(0)), [high] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(t, { toValue: 1, duration: WAVE, easing: Easing.linear, useNativeDriver: true, isInteraction: false }));
    loop.start();
    return () => loop.stop();
  }, [t]);
  const up = on && playing;
  useEffect(() => { Animated.timing(high, { toValue: up ? 1 : 0, duration: up ? 700 : OUT, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }).start(); }, [up, high]);
  const moves = useMemo(() => pieces.map((_, i) => Animated.multiply(high, t.interpolate({ inputRange: STEPS, outputRange: STEPS.map((k) => -Math.sin((k - (i * NEXT) / WAVE) * 2 * Math.PI) * size * HIGH * 0.85) }))), [pieces, size, high, t]);
  return <View style={rowOf(pieces)}>{pieces.map((p, i) => <Animated.Text key={i} style={[styleOf(row, p), { transform: [{ translateY: moves[i] }] }]}>{p.x}</Animated.Text>)}</View>;
}
/** The same words at rest: they wrap in the same places, so nothing jumps when their turn comes. */
const Still = (row: Row) => <View style={rowOf(row.pieces)}>{row.pieces.map((p, i) => <Text key={i} style={styleOf(row, p)}>{p.x}</Text>)}</View>;

export const SungLine = memo(function SungLine({ text, meaning, weights, on, size, line, rest = DIM }: {
  text: string; meaning?: string; weights: Weights; on: boolean; size: number; line: number; /** how bright it is while another line is sung */ rest?: number;
}) {
  const pieces = useMemo(() => {
    const at = new Map(weights);
    return wordsOf(text || '♪').flatMap((w, i): Piece[] => { const heavy = at.get(i) ?? 0; return PACKED.test(w) ? [...w].map((x, k, all) => ({ x, tight: k < all.length - 1, heavy })) : [{ x: w, tight: false, heavy }]; });
  }, [text, weights]);
  const [seen] = useState(() => new Animated.Value(on ? 1 : rest)), [was, setWas] = useState(on), [ending, setEnding] = useState(false);
  if (was !== on) { setWas(on); setEnding(!on); }
  useEffect(() => {
    if (!WEB) Animated.timing(seen, { toValue: on ? 1 : rest, duration: calm() ? 0 : on ? IN : OUT, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }).start();
  }, [on, rest, seen]);
  // its words come to rest before they are drawn still again
  useEffect(() => {
    if (ending) return after(OUT + 60, () => setEnding(false));
  }, [ending]);
  const Words = WEB ? WebWave : (on || ending) && !calm() ? NativeWave : Still;
  return (
    <Animated.View style={[{ flex: 1 }, (WEB ? { opacity: on ? 1 : rest, transition: `opacity ${calm() ? 0 : on ? IN : OUT}ms ease-out` } : { opacity: seen }) as object]}>
      <Words pieces={pieces} size={size} line={line} on={on} />
      {!!meaning && <Text style={{ color: '#D9D0EC', fontSize: size * 0.6, lineHeight: size * 0.84, fontWeight: '600', marginTop: 2, ...(leftwards(text) ? { textAlign: 'right' } : {}) }}>{meaning}</Text>}
    </Animated.View>
  );
});

/** Two pools of the song's colours that drift behind its lyrics. */
export function Drift({ colors }: { colors: [string, string] }) {
  const [v] = useState(() => new Animated.Value(0)), a = useRef<React.ComponentRef<typeof View>>(null), b = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (calm()) return;
    if (WEB) {
      const go = (el: unknown, x: string, y: string, ms: number) => (el as HTMLElement | null)?.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${x},${y}) scale(1.25)` }], { duration: ms, iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
      const all = [go(a.current, '22%', '14%', 17_000), go(b.current, '-20%', '-16%', 23_000)];
      return () => all.forEach((x) => x?.cancel());
    }
    const step = (toValue: number) => Animated.timing(v, { toValue, duration: 15_000, easing: Easing.inOut(Easing.sin), useNativeDriver: true, isInteraction: false });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  const pool = (color: string, place: object, ref: React.RefObject<React.ComponentRef<typeof View> | null>, way: number) => (
    <Animated.View ref={ref} style={[{ position: 'absolute', width: '90%', height: '80%', backgroundImage: `radial-gradient(closest-side, ${color}3D, ${color}00)` } as object, WEB && ({ willChange: 'transform' } as object), place,
      !WEB && { transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, 70 * way] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 90 * way] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.2] }) }] }]} />
  );
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>{pool(colors[0], { left: '-25%', top: '-25%' }, a, 1)}{pool(colors[1], { right: '-25%', bottom: '-20%' }, b, -1)}</View>;
}
const st = StyleSheet.create({ words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' } });
