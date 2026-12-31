/** The player over the whole screen, for wide windows. With nobody at the mouse only the song and its words stay. */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { artAt } from './art';
import { pushBack } from './back';
import { closeFull, useIdle } from './full';
import { Glass } from './glass';
import { Enter, Melt, Press, calm } from './motion';
import { actFor, useKeys } from './shortcuts';
import { useLiked, usePick, useStore } from './store';
import { after } from './timers';
import { Art, ArtistLinks, C, F, Heart, IconBtn, SeekRow, Transport, duskPair, s, softPair, useLyrics } from './ui';

const WEB = Platform.OS === 'web';
type Look = 'cover' | 'vinyl' | 'words';
const LOOKS: [Look, string][] = [['cover', 'Cover'], ['vinyl', 'Vinyl'], ['words', 'Lyrics']];
const KEPT = 'mujik.fullLook';
const REACTIONS: [string, string][] = [['🔥', 'Fire'], ['💜', 'Love'], ['😭', 'Crying'], ['✨', 'Sparkles'], ['💃', 'Dance']];

/** Something that goes on moving, run by the browser itself. It stands still while `on` is false and for those who asked for less movement. */
function useLoop(frames: object[], ms: number, on: boolean, back = false) {
  const ref = useRef<any>(null), run = useRef<any>(null);
  useEffect(() => {
    if (calm() || !ref.current?.animate) return;
    const a = ref.current.animate(frames, { duration: ms, iterations: Infinity, direction: back ? 'alternate' : 'normal', easing: back ? 'ease-in-out' : 'linear' });
    run.current = a;
    return () => { a.cancel(); run.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the movement stays the same while it is on screen
  }, []);
  useEffect(() => { if (on) run.current?.play(); else run.current?.pause(); }, [on]);
  return ref;
}

function Blob({ color, at, to, ms, on }: { color: string; at: object; to: string; ms: number; on: boolean }) {
  const ref = useLoop([{ transform: 'translate(0, 0) scale(1)' }, { transform: to }], ms, on, true);
  return <View ref={ref} style={[{ position: 'absolute', width: '70%', height: '90%', backgroundImage: `radial-gradient(closest-side, ${color}88, ${color}00)` } as object, at]} />;
}

/** One reaction on its way up. */
function Floating({ emoji, x, done }: { emoji: string; x: number; done: () => void }) {
  const [v] = useState(() => new Animated.Value(0)), [way] = useState(() => (Math.random() - 0.5) * 160), [size] = useState(() => 38 + Math.random() * 26);
  const end = useRef(done);
  useEffect(() => { end.current = done; });
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: calm() ? 700 : 2400, easing: Easing.out(Easing.quad), useNativeDriver: !WEB });
    a.start(({ finished }) => { if (finished) end.current(); });
    return () => a.stop();
  }, [v]);
  const far = calm() ? 0 : 1;
  return (
    <Animated.Text aria-hidden style={{ position: 'absolute', left: x, bottom: 150, fontSize: size, opacity: v.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }), transform: [
      { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -460 * far] }) }, { translateX: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, way * far, way * 0.4 * far] }) },
      { scale: v.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0.3, 1.15, 0.95] }) }] }}>{emoji}</Animated.Text>
  );
}

/** Leans towards the mouse. One click plays or pauses, two like the song. */
function Cover({ size, vinyl, onLike }: { size: number; vinyl: boolean; onLike: () => void }) {
  const { current, playing, togglePlay } = useStore('current', 'playing', 'togglePlay');
  const [lean, setLean] = useState({ x: 0, y: 0 });
  const wait = useRef<(() => void) | null>(null);
  useEffect(() => () => wait.current?.(), []);
  const spin = useLoop([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], 9000, playing && vinyl);
  if (!current) return null;
  const tap = () => {
    if (wait.current) { wait.current(); wait.current = null; onLike(); return; }
    wait.current = after(260, () => { wait.current = null; togglePlay(); });
  };
  const move = (e: any) => {
    if (calm() || !e.currentTarget?.getBoundingClientRect) return;
    const r = e.currentTarget.getBoundingClientRect();
    setLean({ x: Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1)), y: Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1)) });
  };
  const hover = WEB ? { onMouseMove: move, onMouseLeave: () => setLean({ x: 0, y: 0 }) } : {};
  const radius = vinyl ? size / 2 : 48;
  return (
    <View {...(hover as object)} style={{ width: size, height: size }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${playing ? 'Pause' : 'Play'}. Press twice to like`} onPress={tap}
        style={{ width: size, height: size, borderRadius: radius, boxShadow: '0 30px 80px rgba(8,3,18,0.6)', transition: 'transform 0.25s ease-out',
          transform: [{ perspective: 1100 }, { rotateY: `${lean.x * 13}deg` }, { rotateX: `${lean.y * -13}deg` }, { scale: playing ? 1 : 0.94 }] } as object}>
        <View ref={spin} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          {vinyl ? (
            <>
              <View style={[StyleSheet.absoluteFill, { borderRadius: radius, backgroundColor: '#0D0912', backgroundImage: 'conic-gradient(rgba(255,255,255,0.16), transparent 12%, transparent 38%, rgba(255,255,255,0.12) 50%, transparent 62%, transparent 88%, rgba(255,255,255,0.16)), repeating-radial-gradient(circle, rgba(255,255,255,0.07) 0 1px, transparent 1px 5px)' } as object]} />
              <Enter key={current.id} y={0} scale={0.8} ms={460}><Art uri={current.art} seed={current.title} by={current.artist} size={Math.round(size * 0.5)} round /></Enter>
              <View style={{ position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: '#0D0912' }} />
            </>
          ) : <Enter key={current.id} y={0} scale={0.88} ms={460}><Art uri={current.art} seed={current.title} by={current.artist} size={size} radius={radius} /></Enter>}
        </View>
      </Pressable>
    </View>
  );
}

/** Over everything else, which the shell hides meanwhile. */
export const FullPlayer = () => <Enter y={50} ms={420} style={[StyleSheet.absoluteFill, { zIndex: 30 }]}><Stage /></Enter>;

function Stage() {
  const { current, playing, message, toggleFav, requestOpen, queue, index, shuffle, volume, setVolume } = useStore('current', 'playing', 'message', 'toggleFav', 'requestOpen', 'queue', 'index', 'shuffle', 'volume', 'setVolume');
  const { width, height } = useWindowDimensions();
  const { lines, active } = useLyrics();
  const [look, setLook] = useState<Look>('cover'), [flying, setFlying] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const count = useRef(0), idle = useIdle(3500);
  useEffect(() => { AsyncStorage.getItem(KEPT).then((v) => { if (LOOKS.some(([k]) => k === v)) setLook(v as Look); }).catch(() => {}); }, []);
  const choose = (v: Look) => { setLook(v); void AsyncStorage.setItem(KEPT, v).catch(() => {}); };
  useEffect(() => pushBack(closeFull), []);
  useEffect(() => {
    // Esc is the browser's own way out of the whole screen, and it does not tell the page about the key
    const left = () => { if (!document.fullscreenElement) closeFull(); };
    if (typeof document !== 'undefined') document.addEventListener('fullscreenchange', left);
    return () => { if (typeof document !== 'undefined') document.removeEventListener('fullscreenchange', left); closeFull(); };
  }, []);
  useKeys((key) => {
    const a = actFor(key);
    if (a === 'close' || a === 'full') { closeFull(); return true; }
    if (a === 'lyrics') { choose(look === 'words' ? 'cover' : 'words'); return true; }
    if (a && ['search', 'queue', 'video', 'home', 'liked', 'playlists', 'talk', 'help'].includes(a)) closeFull(); // they lead to a page behind this one
    return false;
  });
  const react = (emoji: string, x = width / 2 + (Math.random() - 0.5) * width * 0.5, n = 1) => {
    const more = Array.from({ length: n }, () => ({ id: ++count.current, emoji, x: x + (n > 1 ? (Math.random() - 0.5) * 220 : 0) }));
    setFlying((all) => [...all, ...more].slice(-24));
  };
  const liked = useLikedNow();
  if (!current) return null;
  const like = () => { if (!liked) toggleFav(current); react('💜', width * (look === 'words' ? 0.5 : 0.3), 7); };
  const [one, two] = duskPair(current.title), next = shuffle ? undefined : queue[index + 1];
  const words = look === 'words', cover = Math.round(Math.min(width * 0.36, height * 0.56, 620));
  const now = lines[active]?.text || '♪', then = lines[active + 1]?.text, big = words ? Math.min(76, width * 0.045) : Math.min(34, width * 0.022);
  const ease = calm() ? {} : { transition: 'opacity 0.5s, transform 0.6s cubic-bezier(0.22,1,0.36,1)' };
  const chrome = (from: number) => ({ ...ease, opacity: idle ? 0 : 1, visibility: idle ? 'hidden' : 'visible', transitionProperty: 'opacity, transform, visibility', transform: [{ translateY: idle ? from : 0 }] }) as object;
  const sung = lines.length > 0 ? (
    <View style={{ marginTop: words ? 0 : 34, minHeight: big * (words ? 4.4 : 3.2) }}>
      <Enter key={active} y={12} ms={300}>
        <Text numberOfLines={3} style={{ color: C.text, fontSize: big, lineHeight: big * 1.22, fontFamily: F.display, letterSpacing: -big * 0.02 }}>{now}</Text>
        {!!then && <Text numberOfLines={words ? 2 : 1} style={{ color: 'rgba(247,241,255,0.62)', fontSize: big * 0.66, lineHeight: big * 0.9, marginTop: big * 0.4, fontFamily: F.displayB }}>{then}</Text>}
      </Enter>
    </View>
  ) : words ? <Text style={{ color: C.dim, fontSize: 24, fontFamily: F.displayB }}>No timed lyrics for this song</Text> : null;
  return (
    <View accessibilityViewIsModal aria-label="Full screen player" style={[StyleSheet.absoluteFill, { backgroundColor: C.bg, overflow: 'hidden', cursor: idle ? 'none' : 'auto' } as object]}>
      <Melt colors={softPair(current.title, 0.6)} style={StyleSheet.absoluteFill} />
      {!!current.art && <Enter key={'b' + current.id} y={0} ms={800} style={StyleSheet.absoluteFill}><Image source={{ uri: artAt(current.art, 120) }} blurRadius={WEB ? 60 : 16} resizeMode="cover" style={{ position: 'absolute', left: -80, right: -80, top: -80, bottom: -80, opacity: 0.55 }} /></Enter>}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Blob key={one + 1} color={one} at={{ left: '-15%', top: '-25%' }} to="translate(28%, 22%) scale(1.25)" ms={13000} on={playing} />
        <Blob key={two + 2} color={two} at={{ right: '-15%', bottom: '-25%' }} to="translate(-26%, -20%) scale(1.2)" ms={17000} on={playing} />
        <LinearGradient colors={['rgba(24,8,30,0.35)', 'rgba(24,8,30,0.45)', 'rgba(24,8,30,0.82)']} style={StyleSheet.absoluteFill} />
      </View>

      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: width * 0.05, paddingHorizontal: width * 0.06, paddingBottom: 96, ...ease, transform: [{ translateY: idle ? 40 : 0 }, { scale: idle ? 1.05 : 1 }] } as object}>
        {!words && <Cover size={cover} vinyl={look === 'vinyl'} onLike={like} />}
        <View style={words ? { width: '100%', maxWidth: 1200 } : { flex: 1, minWidth: 0, maxWidth: 760 }}>
          {words ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 36 }}>
              <Art uri={current.art} seed={current.title} by={current.artist} size={72} radius={22} />
              <View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={{ color: C.text, fontSize: 22, fontFamily: F.displayB }}>{current.title}</Text><Text numberOfLines={1} style={{ color: '#EADFF7', fontSize: 16, marginTop: 2 }}>{current.artist}</Text></View>
            </View>
          ) : (
            <Enter key={current.id} y={18} ms={460}>
              <Text numberOfLines={3} style={{ color: C.text, fontSize: Math.min(72, width * 0.043), lineHeight: Math.min(78, width * 0.047), fontFamily: F.display, letterSpacing: -1.5 }}>{current.title}</Text>
              <View style={{ marginTop: 10 }}><ArtistLinks t={current} style={{ color: '#EADFF7', fontSize: 20 }} onOpen={(c) => { closeFull(); requestOpen('artist', current, c); }} /></View>
            </Enter>
          )}
          {sung}
        </View>
      </View>

      <View pointerEvents="box-none" style={[{ position: 'absolute', left: 24, right: 24, top: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, chrome(-24)]}>
        <Glass style={{ borderRadius: 28, padding: 4 }}><IconBtn name="chevron-down" label="Leave full screen" size={24} color={C.text} style={{ width: 46, height: 46, borderRadius: 23 }} onPress={closeFull} /></Glass>
        <Glass accessibilityRole="radiogroup" accessibilityLabel="What to show" style={{ flexDirection: 'row', borderRadius: 28, padding: 5, gap: 4 }}>
          {LOOKS.map(([k, name]) => (
            <Pressable key={k} accessibilityRole="radio" aria-checked={look === k} accessibilityLabel={name} onPress={() => choose(k)}
              style={({ hovered }: any) => ({ height: 44, justifyContent: 'center', paddingHorizontal: 20, borderRadius: 22, backgroundColor: look === k ? C.amber : hovered ? 'rgba(247,241,255,0.12)' : 'transparent' })}>
              <Text style={{ color: look === k ? C.onAmber : C.text, fontSize: 14, fontWeight: '700' }}>{name}</Text>
            </Pressable>
          ))}
        </Glass>
        <Glass style={{ flexDirection: 'row', borderRadius: 28, padding: 5 }}>
          {REACTIONS.map(([emoji, name]) => (
            <Press key={name} depth={0.7} accessibilityLabel={`React: ${name}`} onPress={() => react(emoji, undefined, 3)}
              style={({ hovered }) => [{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' }, hovered && { backgroundColor: 'rgba(247,241,255,0.14)', transform: [{ scale: 1.15 }] }]}>
              <Text style={{ fontSize: 22 }}>{emoji}</Text>
            </Press>
          ))}
        </Glass>
      </View>

      <View pointerEvents="box-none" style={[{ position: 'absolute', left: 24, right: 24, bottom: 24, alignItems: 'center' }, chrome(40)]}>
        {!!next && <Text numberOfLines={1} style={{ color: '#EADFF7', fontSize: 14, marginBottom: 12 }}>Next: {next.title} · {next.artist}</Text>}
        <Glass style={{ width: '100%', maxWidth: 1080, flexDirection: 'row', alignItems: 'center', gap: 18, borderRadius: 42, paddingHorizontal: 22, height: 96 }}>
          <Transport />
          <View style={{ flex: 1, minWidth: 0 }}><SeekRow /></View>
          <View style={{ flexDirection: 'row' }}>
            <Heart key={'h' + current.id} t={current} size={22} color={C.text} />
            <IconBtn name={volume === 0 ? 'volume-mute' : 'volume-high'} label={volume === 0 ? 'Sound on' : 'Mute'} color={C.text} onPress={() => setVolume(volume === 0 ? 1 : 0)} />
          </View>
        </Glass>
      </View>

      <View pointerEvents="none" style={StyleSheet.absoluteFill}>{flying.map((f) => <Floating key={f.id} emoji={f.emoji} x={f.x} done={() => setFlying((all) => all.filter((o) => o.id !== f.id))} />)}</View>
      {!!message && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 96, alignItems: 'center' }}><Enter key={message} y={-10}><Text numberOfLines={1} style={s.toast}>{message}</Text></Enter></View>}
    </View>
  );
}
function useLikedNow() { return useLiked(usePick((x) => x.current) ?? NOTHING); }
const NOTHING = { id: '', title: '', artist: '' } as Parameters<typeof useLiked>[0];
