/**
 * A line of lyrics while it is sung. Its words light up one after the other, and the ones that carry the weight glow, in colour, as they
 * come. Lyrics only say when a line starts, so the moment of each word is worked out from its length and the time until the next line.
 * Nothing here changes the size of a box: only opacity, place and scale move, which the browser and the phone do by themselves.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Weights, wordsOf } from './meaning';
import { calm } from './motion';
import { shown } from './position';
import { usePick } from './store';

const WEB = Platform.OS === 'web';
const GLOW = { 1: '#FFB547', 2: '#FF7E6B' } as const, TEXT = '#F7F1FF', FONT = 'BricolageGrotesque_700Bold';
const UNSUNG = 0.5;
type Word = { text: string; /** no space after it */ tight?: boolean; /** seconds into the line, and how long it takes */ at: number; takes: number; heavy: 0 | 1 | 2 };

const PACKED = /[\u3040-\u30ff\u3400-\u9fff]/; // written without spaces
/** The words of a line and when each is sung. `span`: seconds until the next line. */
export function timeWords(line: string, span: number, weights: Weights): Word[] {
  if (!line) { // music only: dots that fill up until the singing goes on
    const each = Math.max(0.5, (span - 0.4) / 3);
    return [0, 1, 2].map((i) => ({ text: '●', at: i * each, takes: each, heavy: 0 }));
  }
  const parts = wordsOf(line).flatMap((w, i): Pick<Word, 'text' | 'tight' | 'heavy'>[] => {
    const heavy = weights.find(([k]) => k === i)?.[1] ?? 0;
    return PACKED.test(w) ? [...w].map((ch, k, all) => ({ text: ch, tight: k < all.length - 1, heavy })) : [{ text: w, tight: false, heavy }];
  });
  // a heavy word is held a little longer
  const size = parts.map((p) => (p.tight ? 1.6 : [...p.text].length + 2) * (1 + p.heavy * 0.25)), all = size.reduce((a, b) => a + b, 0);
  const time = Math.min(Math.max(0.4, span * 0.9), Math.max(0.6, all * 0.088));
  let at = 0;
  return parts.map((p, i) => { const takes = (size[i] / all) * time, w = { ...p, at, takes: Math.max(0.28, takes * 1.15) }; at += takes; return w; });
}
/** Written from right to left. */
const leftwards = (x: string) => /[\u0590-\u08ff]/.test(x);

type Look = { size: number; line: number };
const wordStyle = ({ size, line }: Look, w: Word) => ({ fontSize: size, lineHeight: line, fontFamily: FONT, letterSpacing: size * -0.017, color: TEXT, marginEnd: w.tight ? 0 : size * 0.25 });
type Run = { words: Word[]; look: Look; on: boolean; /** the song's second the line starts at */ start: number };

/** Calls back whenever the song and the line's own clock may differ: at the start, when it stops or goes on, and after a jump. */
function useClock(on: boolean, start: number, set: (into: number, running: boolean) => void) {
  const playing = usePick((s) => s.playing);
  useEffect(() => {
    if (!on) return;
    const into = () => Math.max(0, shown.get() - start);
    let from = into(), at = Date.now();
    set(from, playing);
    return shown.on(() => {
      const now = into(), thought = playing ? from + (Date.now() - at) / 1000 : from;
      if (Math.abs(now - thought) < 0.7) return;
      from = now; at = Date.now();
      set(from, playing);
    });
  }, [on, start, set, playing]);
}

/* ---------- Browser: the words are animations it plays, holds and winds by itself ---------- */
function WebWords({ words, look, on, start }: Run) {
  const box = useRef<React.ComponentRef<typeof View>>(null), runs = useRef<Animation[]>([]);
  const set = useMemo(() => (into: number, running: boolean) => {
    const els = [...((box.current as unknown as HTMLElement | null)?.children ?? [])] as HTMLElement[];
    if (!runs.current.length && !calm()) {
      runs.current = els.map((el, i) => {
        const w = words[i], up = w.heavy ? w.heavy * 0.05 : 0;
        return el.animate(w.heavy
          ? [{ opacity: UNSUNG, transform: 'translateY(4px) scale(1)' }, { opacity: 1, transform: `translateY(-3px) scale(${1 + up})`, offset: 0.4 }, { opacity: 1, transform: 'none' }]
          : [{ opacity: UNSUNG, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
        { delay: w.at * 1000, duration: w.takes * 1000 + (w.heavy ? 450 : 160), easing: 'cubic-bezier(0.22,1,0.36,1)', fill: 'both' });
      });
    }
    runs.current.forEach((a) => { a.currentTime = into * 1000; if (running) a.play(); else a.pause(); });
  }, [words]);
  useClock(on, start, set);
  useEffect(() => {
    if (!on) return;
    const el = box.current as unknown as HTMLElement | null;
    return () => { // words that were still dark light up on the way out
      const els = [...(el?.children ?? [])] as HTMLElement[], left = els.map((x) => Number(getComputedStyle(x).opacity));
      runs.current.forEach((a) => a.cancel());
      runs.current = [];
      els.forEach((x, i) => { if (left[i] < 0.98) x.animate([{ opacity: left[i] }, { opacity: 1 }], { duration: 450, easing: 'ease-out' }); });
    };
  }, [on, words]);
  return (
    <View ref={box} style={[st.words, leftwards(words[0]?.text ?? '') && { flexDirection: 'row-reverse' }]}>
      {words.map((w, i) => {
        const lit = on && w.heavy > 0, color = w.heavy ? GLOW[w.heavy] : TEXT;
        return <Text key={i} style={[wordStyle(look, w), w.heavy > 0 && { color: lit ? color : TEXT, textShadow: `0 0 ${w.heavy * 12}px ${color}${lit ? (w.heavy === 2 ? '99' : '66') : '00'}`, transition: `color 0.5s ease-out, text-shadow 0.7s ease-out`, transitionDelay: lit ? `${w.at}s` : '0s' } as object]}>{w.text}</Text>;
      })}
    </View>
  );
}

/* ---------- Phone and TV: one clock per line, which the system runs; every word is drawn from it ---------- */
function NativeWords({ words, look, on, start }: Run) {
  const end = words.length ? words[words.length - 1].at + words[words.length - 1].takes + 0.6 : 1;
  const [t] = useState(() => new Animated.Value(on ? 0 : end)), [lit] = useState(() => new Animated.Value(on ? 1 : 0));
  const set = useMemo(() => (into: number, running: boolean) => {
    t.stopAnimation();
    t.setValue(calm() ? end : Math.min(end, into));
    if (running && into < end && !calm()) Animated.timing(t, { toValue: end, duration: (end - into) * 1000, easing: Easing.linear, useNativeDriver: true, isInteraction: false }).start();
  }, [t, end]);
  useClock(on, start, set);
  useEffect(() => {
    Animated.timing(lit, { toValue: on ? 1 : 0, duration: on ? 120 : 500, useNativeDriver: true, isInteraction: false }).start();
    if (!on) Animated.timing(t, { toValue: end, duration: 350, useNativeDriver: true, isInteraction: false }).start();
  }, [on, lit, t, end]);
  return (
    <View style={[st.words, leftwards(words[0]?.text ?? '') && { flexDirection: 'row-reverse' }]}>
      {words.map((w, i) => {
        const range = [w.at, w.at + w.takes], soft = { extrapolate: 'clamp' as const };
        const opacity = t.interpolate({ inputRange: range, outputRange: [UNSUNG, 1], ...soft }), y = t.interpolate({ inputRange: range, outputRange: [3, 0], ...soft });
        if (!w.heavy) return <Animated.Text key={i} style={[wordStyle(look, w), { opacity, transform: [{ translateY: y }] }]}>{w.text}</Animated.Text>;
        const scale = t.interpolate({ inputRange: [w.at, w.at + w.takes * 0.5, w.at + w.takes + 0.4], outputRange: [1, 1 + w.heavy * 0.05, 1], ...soft });
        return (
          <Animated.View key={i} style={{ opacity, transform: [{ translateY: y }, { scale }], marginEnd: w.tight ? 0 : look.size * 0.25, flexShrink: 1 }}>
            <Text style={[wordStyle(look, w), { marginEnd: 0 }]}>{w.text}</Text>
            <Animated.Text style={[wordStyle(look, w), { marginEnd: 0, position: 'absolute', left: 0, top: 0, right: 0, color: GLOW[w.heavy], textShadowColor: GLOW[w.heavy] + '99', textShadowRadius: w.heavy * 7, opacity: Animated.multiply(lit, t.interpolate({ inputRange: range, outputRange: [0, 1], ...soft })) }]}>{w.text}</Animated.Text>
          </Animated.View>
        );
      })}
    </View>
  );
}
/** The same words at rest. They wrap as they do while sung, so nothing moves when their turn comes. */
function Still({ words, look }: { words: Word[]; look: Look }) {
  return <View style={[st.words, leftwards(words[0]?.text ?? '') && { flexDirection: 'row-reverse' }]}>{words.map((w, i) => <Text key={i} style={[wordStyle(look, w), { flexShrink: 1 }]}>{w.text}</Text>)}</View>;
}
const NOTE: Word[] = [{ text: '♪', at: 0, takes: 0.4, heavy: 0 }];

export const SungLine = memo(function SungLine({ text, meaning, weights, on, near, start, span, size, line, fade, small = 1 }: {
  text: string; meaning?: string; weights: Weights; on: boolean; /** its turn comes soon, or has just been */ near: boolean; start: number; span: number;
  size: number; line: number; /** how bright it is at rest */ fade: number; /** its scale at rest */ small?: number;
}) {
  const words = useMemo(() => (text || (on && span > 3) ? timeWords(text, span, weights) : NOTE), [text, span, weights, on]);
  const look = useMemo(() => ({ size, line }), [size, line]);
  const [grow] = useState(() => new Animated.Value(on ? 1 : 0)), [seen] = useState(() => new Animated.Value(on ? 1 : fade));
  useEffect(() => {
    if (WEB) return;
    Animated.timing(grow, { toValue: on ? 1 : 0, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false }).start();
    // its words start dark by themselves
    if (on) { seen.stopAnimation(); seen.setValue(1); } else Animated.timing(seen, { toValue: fade, duration: 520, useNativeDriver: true, isInteraction: false }).start();
  }, [on, fade, grow, seen]);
  const move = WEB ? { opacity: on ? 1 : fade, transform: [{ scale: on ? 1 : small }], transition: `transform 0.6s cubic-bezier(0.22,1,0.36,1)${on ? '' : ', opacity 0.6s ease-out'}` }
    : { opacity: seen, transform: [{ scale: grow.interpolate({ inputRange: [0, 1], outputRange: [small, 1] }) }] };
  const Words = WEB ? WebWords : NativeWords;
  return (
    <Animated.View style={[{ flex: 1, transformOrigin: 'left center' }, move as object]}>
      {near || on ? <Words words={words} look={look} on={on} start={start} /> : <Still words={words} look={look} />}
      {!!meaning && <Text style={{ color: '#CBBFE6', fontSize: size * 0.6, lineHeight: size * 0.84, fontWeight: '600', marginTop: 2, ...(leftwards(text) ? { textAlign: 'right' } : {}) }}>{meaning}</Text>}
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
