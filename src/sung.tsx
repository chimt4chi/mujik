/**
 * A line of lyrics. The one being sung turns bright as a whole, the others wait equally dim, and nothing jumps or changes size. The words
 * that carry the weight have a soft light around them while their line is sung.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Weights } from './meaning';
import { calm } from './motion';

const WEB = Platform.OS === 'web';
const TEXT = '#FFFFFF', FONT = 'BricolageGrotesque_700Bold';
/** How bright a line is while it waits, and how long it takes to light up and to go dim again. */
const DIM = 0.4, IN = 320, OUT = 480;
/** Written from right to left. */
const leftwards = (x: string) => /[\u0590-\u08ff]/.test(x);

export const SungLine = memo(function SungLine({ text, meaning, weights, on, size, line, rest = DIM }: {
  text: string; meaning?: string; weights: Weights; on: boolean; size: number; line: number; /** how bright it is while another line is sung */ rest?: number;
}) {
  // `weights` counts the words; the spaces between them are pieces of their own here
  const pieces = useMemo(() => {
    const at = new Map(weights);
    return (text || '♪').trim().split(/(\s+)/).map((x, i) => ({ x, heavy: i % 2 ? 0 : at.get(i / 2) ?? 0 }));
  }, [text, weights]);
  const [seen] = useState(() => new Animated.Value(on ? 1 : rest));
  useEffect(() => {
    if (!WEB) Animated.timing(seen, { toValue: on ? 1 : rest, duration: calm() ? 0 : on ? IN : OUT, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }).start();
  }, [on, rest, seen]);
  const ms = on ? IN : OUT, side = leftwards(text) ? ({ textAlign: 'right', writingDirection: 'rtl' } as const) : undefined;
  // the light fades with its line; fading it by itself would paint the text anew for every frame
  const glow = (heavy: number) => (WEB ? { textShadow: `0 0 ${heavy * 11}px rgba(255,255,255,${on ? 0.3 + heavy * 0.15 : 0})`, transition: `text-shadow 0s ${on ? 0 : ms}ms` }
    : on ? { textShadowColor: `rgba(255,255,255,${0.3 + heavy * 0.15})`, textShadowRadius: heavy * 8, textShadowOffset: { width: 0, height: 0 } } : undefined) as object | undefined;
  return (
    <Animated.View style={[{ flex: 1 }, (WEB ? { opacity: on ? 1 : rest, transition: `opacity ${calm() ? 0 : ms}ms ease-out` } : { opacity: seen }) as object]}>
      <Text style={[{ fontSize: size, lineHeight: line, fontFamily: FONT, letterSpacing: size * -0.017, color: TEXT }, side]}>
        {pieces.map(({ x, heavy }, i) => (heavy ? <Text key={i} style={glow(heavy)}>{x}</Text> : x))}
      </Text>
      {!!meaning && <Text style={[{ color: '#D9D0EC', fontSize: size * 0.6, lineHeight: size * 0.84, fontWeight: '600', marginTop: 2 }, side]}>{meaning}</Text>}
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
