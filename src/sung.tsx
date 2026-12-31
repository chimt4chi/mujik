/**
 * A line of lyrics. While it is sung, its letters light up from the first to the last, and a small wave runs through the word that is being
 * sung (or what else the listener picked, see looks.ts); the words before it stay bright and the ones after it wait dim, both still. Many songs come with the moment of every word. For the
 * others it is worked out from the length of the word, the time until the next line and how fast the song is sung.
 * Every word is a box of its own that never changes size, so nothing wraps anew. The words that carry the weight have a soft light.
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Weights, wordsOf } from './meaning';
import { LOOKS, Look, useLook } from './looks';
import { calm } from './motion';
import { shown } from './position';
import { usePick } from './store';
import { after } from './timers';
import { isTV } from './tv';

const WEB = Platform.OS === 'web';
const TEXT = '#FFFFFF', FONT = 'BricolageGrotesque_700Bold';
/** How bright words are that wait, and how long a line takes to light up and to go dim again. */
const DIM = 0.4, IN = 320, OUT = 480;
/** The way of one letter while the wave passes: up, a little below its place, and back. How high is up to the look. */
const HOP = [0, -0.3, -0.72, -0.97, -1, -0.8, -0.42, -0.05, 0.18, 0.16, 0];
/** The part of its way in which a letter lights up. */
const LIT = 0.4;
/** Written from right to left. */
const leftwards = (x: string) => /[\u0590-\u08ff]/.test(x);
const PACKED = /[\u3040-\u30ff\u3400-\u9fff]/; // written without spaces
/** Letters that stand by themselves. In other scripts they are joined, so there the word moves as one. */
/** On a TV every word moves as one: forty letters that each move by themselves are too much for it. */
const APART = /^[\u0021-\u058f\u10a0-\u10ff\u1e00-\u206f\uac00-\ud7a3]{2,16}$/;

/** `at`, `takes`: seconds into the line, and how long it is sung. */
type Piece = { x: string; /** the word it belongs to */ word: number; letters: string[]; /** no space after it */ tight: boolean; heavy: 0 | 1 | 2; at: number; takes: number };
type Row = { look: Look; pieces: Piece[]; size: number; line: number; on: boolean; rest: number };

const unitsOf = (text: string) => wordsOf(text).reduce((n, w) => n + (PACKED.test(w) ? [...w].length * 3 : w.length + 2), 0);
/** How fast a song is sung: seconds for each letter in its usual line. A line before a pause must not crawl until the next one. */
export function paceOf(lines: { t: number; text: string }[]): number {
  const all = lines.flatMap((l, i) => { const n = unitsOf(l.text), next = lines[i + 1]; return n && next && next.t > l.t ? [(next.t - l.t) / n] : []; }).sort((a, b) => a - b);
  return all.length ? Math.min(0.3, all[all.length >> 1]) : 0.11;
}
function piecesOf(text: string, weights: Weights, span: number, pace: number, times?: number[], ends?: number): Piece[] {
  const heavies = new Map(weights);
  const parts = wordsOf(text || '♪').flatMap((w, i) => {
    const heavy: Piece['heavy'] = heavies.get(i) ?? 0;
    return PACKED.test(w) ? [...w].map((x, k, all) => ({ x, word: i, letters: [x], tight: k < all.length - 1, heavy })) : [{ x: w, word: i, letters: APART.test(w) ? w.normalize('NFC').match(/[^\u0300-\u036f][\u0300-\u036f]*/g) ?? [w] : [w], tight: false, heavy }];
  });
  // a heavy word is held a little longer
  const long = parts.map((p) => (PACKED.test(p.x) ? 3 : p.x.length + 2) * (1 + p.heavy * 0.2)), all = long.reduce((a, b) => a + b, 0);
  const time = Math.max(0.4, Math.min((ends ?? span) * 0.94, all * pace));
  if (times?.length && times.length === wordsOf(text).length) {
    const over = Math.max(times[times.length - 1], Math.min(span, ends ?? span));
    // until the next word starts, unless that is a pause: then as long as a word that is held. A word in letters without spaces between
    // them (Japanese: it may be half the line) is shared out among its letters.
    return times.flatMap((from, w) => {
      const own = parts.flatMap((p, i) => (p.word === w ? [i] : [])), size = own.reduce((n, i) => n + long[i], 0);
      const takes = Math.max(w < times.length - 1 ? 0.08 : 0.25, Math.min((times[w + 1] ?? over) - from, Math.max(1.2, size * pace * 3)));
      let at = from;
      return own.map((i) => { const piece = { ...parts[i], at, takes: (long[i] / size) * takes }; at += piece.takes; return piece; });
    });
  }
  let at = 0;
  return parts.map((p, i) => { const takes = (long[i] / all) * time, piece = { ...p, at, takes }; at += takes; return piece; });
}
/** When letter `k` of a word starts to move, and how long the wave takes to pass it: it is over when the next word begins. */
const waveOf = ({ letters, at, takes }: Piece, k: number, look: Look) => (LOOKS[look].by === 'line' ? { from: 0, ms: IN / 1000 / LIT }
  : { from: at + (k / letters.length) * takes * 0.62, ms: Math.min(1, Math.max(0.26, takes * 0.5)) });
/** How far things move in this look; not at all for those who asked their device for less motion. */
const moveOf = (look: Look, size: number) => (calm() ? { high: 0, grow: 0 } : { high: size * LOOKS[look].high, grow: LOOKS[look].grow - 1 });

const gapOf = (size: number, { x, tight }: Piece) => ({ [leftwards(x) ? 'marginLeft' : 'marginRight']: tight ? 0 : size * 0.25 });
const styleOf = ({ size, line, on }: Row, { heavy }: Piece): object => ({
  fontSize: size, lineHeight: line, fontFamily: FONT, letterSpacing: size * -0.017, color: TEXT, flexShrink: 1,
  // the light fades with its word; fading it by itself would paint the text anew for every frame
  ...(!heavy || isTV ? {} : WEB ? { textShadow: `0 0 ${heavy * 11}px rgba(255,255,255,${on ? 0.3 + heavy * 0.15 : 0})`, transition: `text-shadow 0s ${on ? 0 : OUT}ms` }
    : on ? { textShadowColor: `rgba(255,255,255,${0.3 + heavy * 0.15})`, textShadowRadius: heavy * 8, textShadowOffset: { width: 0, height: 0 } } : {}),
});
const rowOf = (pieces: Piece[]) => [st.words, leftwards(pieces[0]?.x ?? '') && ({ flexDirection: 'row-reverse' } as const)];

/** Calls back whenever the song and the line's own clock may differ: at the start, when it stops or goes on, and after a jump. */
function useClock(on: boolean, start: number, set: (into: number, running: boolean) => void, demo = 0) {
  const playing = usePick((s) => s.playing);
  useEffect(() => {
    if (!on) return;
    if (demo) {
      set(0, true);
      const again = setInterval(() => set(0, true), demo * 1000);
      return () => clearInterval(again);
    }
    let from = shown.now(playing) - start, at = Date.now();
    set(from, playing);
    return shown.on(() => {
      const now = shown.now(playing) - start, thought = playing ? from + (Date.now() - at) / 1000 : from;
      if (Math.abs(now - thought) < 0.2) return;
      from = now; at = Date.now();
      set(from, playing);
    });
  }, [on, start, set, playing, demo]);
}

/** A word in letters. The whole word lies unseen below them, so it takes the same room as at rest. */
function Word({ row, piece, letter }: { row: Row; piece: Piece; letter: (k: number, look: object) => React.ReactNode }) {
  const look = styleOf(row, piece), gap = gapOf(row.size, piece);
  if (piece.letters.length < 2) return letter(0, { ...look, ...gap });
  return (
    <View style={[{ flexShrink: 1 }, gap]}>
      <Text style={[look, { opacity: 0 }]}>{piece.x}</Text>
      <View style={st.letters}>{piece.letters.map((_, k) => letter(k, { ...look, flexShrink: 0 }))}</View>
    </View>
  );
}

/** Browser: the letters are animations that it plays, holds and winds by itself. */
function WebSung({ start, demo, ...row }: Row & { start: number; demo?: number }) {
  const { look, pieces, size, on, rest } = row, els = useRef<HTMLElement[]>([]), runs = useRef<Animation[]>([]);
  const waves = useMemo(() => pieces.flatMap((p) => p.letters.map((_, k) => waveOf(p, k, look))), [pieces, look]);
  const set = useMemo(() => (into: number, running: boolean) => {
    if (!runs.current.length) {
      const { high, grow } = moveOf(look, size);
      runs.current = waves.map(({ from, ms }, i) => els.current[i].animate(
        HOP.map((y, k) => ({ opacity: Math.min(1, rest + ((1 - rest) * k) / (HOP.length - 1) / LIT), transform: `translateY(${y * high}px)${grow ? ` scale(${1 - Math.min(0, y) * grow})` : ''}` })), { delay: from * 1000, duration: ms * 1000, fill: 'both' }));
    }
    runs.current.forEach((a) => { a.currentTime = into * 1000; if (running) a.play(); else a.pause(); });
  }, [waves, size, rest, look]);
  useClock(on, start, set, demo);
  useEffect(() => {
    if (!on) return;
    const all = els.current;
    return () => { // from wherever they are back to rest
      const were = runs.current.map((_, i) => { const now = getComputedStyle(all[i]); return { opacity: now.opacity, transform: now.transform }; });
      runs.current.forEach((a) => a.cancel());
      runs.current = [];
      were.forEach((w, i) => all[i].animate([w, { opacity: rest, transform: 'none' }], { duration: OUT, easing: 'ease-out' }));
    };
  }, [on, waves, size, rest]);
  const first = useMemo(() => pieces.map((_, i) => pieces.slice(0, i).reduce((n, p) => n + p.letters.length, 0)), [pieces]);
  return (
    <View style={rowOf(pieces)}>
      {pieces.map((p, i) => <Word key={i} row={row} piece={p} letter={(k, look) => <Text key={k} ref={(el) => { if (el) els.current[first[i] + k] = el as unknown as HTMLElement; }} style={[look, { opacity: rest }]}>{p.letters[k]}</Text>} />)}
    </View>
  );
}

/** Phone and TV: one clock for the line, which the system runs, and every letter is drawn from it. */
function NativeSung({ start, demo, ...row }: Row & { start: number; demo?: number }) {
  const { look, pieces, size, on, rest } = row, last = pieces[pieces.length - 1], end = last.at + last.takes + 1;
  const [t] = useState(() => new Animated.Value(demo ? 0 : shown.get() - start)), [lit] = useState(() => new Animated.Value(1));
  const set = useMemo(() => (into: number, running: boolean) => {
    t.stopAnimation();
    t.setValue(Math.min(end, into));
    if (running && into < end) Animated.timing(t, { toValue: end, duration: (end - into) * 1000, easing: Easing.linear, useNativeDriver: true, isInteraction: false }).start();
  }, [t, end]);
  useClock(on, start, set, demo);
  useEffect(() => { Animated.timing(lit, { toValue: on ? 1 : 0, duration: on ? 0 : OUT, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }).start(); }, [on, lit]);
  const moves = useMemo(() => {
    const { high, grow } = moveOf(look, size);
    return pieces.map((p) => p.letters.map((_, k) => {
      const { from, ms } = waveOf(p, k, look), soft = { extrapolate: 'clamp' as const };
      const hop = (by: number, up?: boolean) => Animated.multiply(lit, t.interpolate({ inputRange: HOP.map((_y, n) => from + (ms * n) / (HOP.length - 1)), outputRange: HOP.map((y) => (up ? Math.min(0, y) : y) * by), ...soft }));
      return {
        opacity: Animated.multiply(lit, t.interpolate({ inputRange: [from, from + ms * LIT], outputRange: [0, 1], ...soft })).interpolate({ inputRange: [0, 1], outputRange: [rest, 1] }),
        ...(high || grow ? { transform: [{ translateY: hop(high) }, ...(grow ? [{ scale: Animated.add(1, hop(-grow, true)) }] : [])] } : {}),
      };
    }));
  }, [pieces, size, rest, t, lit, look]);
  return <View style={rowOf(pieces)}>{pieces.map((p, i) => <Word key={i} row={row} piece={p} letter={(k, look) => <Animated.Text key={k} style={[look, moves[i][k]]}>{p.letters[k]}</Animated.Text>} />)}</View>;
}
/** The same words at rest: they wrap in the same places, so nothing jumps when their turn comes. */
const Still = (row: Row) => <View style={[rowOf(row.pieces), { opacity: row.rest }]}>{row.pieces.map((p, i) => <Text key={i} style={[styleOf(row, p), gapOf(row.size, p)]}>{p.x}</Text>)}</View>;

export const SungLine = memo(function SungLine({ text, meaning, weights, on, start, span, pace, words, ends, size, line, rest = DIM, look: own, demo }: {
  text: string; meaning?: string; weights: Weights; on: boolean; /** the song's second it starts at */ start: number; /** seconds until the next line */ span: number; /** see paceOf */ pace: number; /** when each word is sung and when the line is over, in seconds after its start, if known */ words?: number[]; ends?: number;
  size: number; line: number; /** how bright it is while another line is sung */ rest?: number; /** instead of the listener's choice */ look?: Look; /** no song: it sings itself again every so many seconds */ demo?: number;
}) {
  const chosen = useLook(), look = own ?? chosen;
  const pieces = useMemo(() => {
    const all = piecesOf(text, weights, span, pace, words, ends);
    return LOOKS[look].by === 'letter' && !isTV ? all : all.map((p) => (p.letters.length > 1 ? { ...p, letters: [p.x] } : p));
  }, [text, weights, span, pace, words, ends, look]);
  const [seen] = useState(() => new Animated.Value(on ? 1 : rest)), [was, setWas] = useState(on), [ending, setEnding] = useState(false);
  if (was !== on) { setWas(on); setEnding(!on); }
  useEffect(() => {
    if (!WEB) Animated.timing(seen, { toValue: on ? 1 : rest, duration: calm() ? 0 : on ? IN : OUT, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }).start();
  }, [on, rest, seen]);
  // its words come to rest before they are drawn still again
  useEffect(() => {
    if (ending) return after(OUT + 60, () => setEnding(false));
  }, [ending]);
  const row = { look, pieces, size, line, on }, Sung = WEB ? WebSung : NativeSung;
  return (
    <View style={{ flex: 1 }}>
      {/* a line picked with the remote starts as dim as any other, or its progress could not be seen */}
      {on || ending ? <Sung key={look} {...row} rest={DIM} start={start} demo={demo} /> : <Still {...row} rest={rest} />}
      {!!meaning && (
        <Animated.Text style={[{ color: '#D9D0EC', fontSize: size * 0.6, lineHeight: size * 0.84, fontWeight: '600', marginTop: 2, ...(leftwards(text) ? { textAlign: 'right' } : {}) },
          (WEB ? { opacity: on ? 1 : rest, transition: `opacity ${calm() ? 0 : on ? IN : OUT}ms ease-out` } : { opacity: seen }) as object]}>{meaning}</Animated.Text>
      )}
    </View>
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
const st = StyleSheet.create({ words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' }, letters: { position: 'absolute', left: 0, top: 0, flexDirection: 'row' } });
