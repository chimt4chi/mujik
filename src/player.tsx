/** The phone player: the mini player above the tabs, the full-screen player it opens into, and the queue. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtistInfo, Credit, Track, artistCredits, artistInfo } from './api';
import { pushBack } from './back';
import { DevicesButton } from './connect';
import { artAt } from './art';
import { Glass, glass } from './glass';
import { Icon } from './icon';
import { Loader } from './loading';
import { Enter, Melt, Press, justSwiped, useSwipe } from './motion';
import { shown, usePosition } from './position';
import { usePick, useStore } from './store';
import { after } from './timers';
import { setPlayerOpen, setVideoRect, usePlayerOpen, useVideoOpen, useVideoReady, videoScroll } from './video';
import {
  Art, ArtistLinks, C, EmptyState, F, Heart, IconBtn, LyricsModal, MoreButton, QueueRow, QueueSearch, PlayButton, PlayerControls, IconName,
  s, softPair, useArtistPhoto, useLyrics,
  RefreshQueue,
} from './ui';

/** Which way the last change of song went: 1 to a later one in the queue, -1 back, 0 before there was any. */
function useTurn(): number {
  const { current, index } = useStore('current', 'index');
  const [at, setAt] = useState({ id: current?.id, index, turn: 0 });
  if (at.id !== current?.id) setAt({ id: current?.id, index, turn: !at.id ? 0 : index < at.index ? -1 : 1 });
  return at.turn;
}

export function MiniPlayer() {
  const { current, message, next, prev } = useStore('current', 'message', 'next', 'prev');
  const turn = useTurn();
  const open = usePlayerOpen();
  const swipe = useSwipe({ left: next, right: prev });
  // above the player, without taking room: the page behind must not move for it
  const toast = !!message && !open && <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: '100%', alignItems: 'center' }}><Enter key={message} scale={0.94}><Text style={s.toast} numberOfLines={1}>{message}</Text></Enter></View>;
  if (!current) return <View>{toast}</View>;
  return (
    <Enter y={80} ms={460}>
      {toast}
      {/* around the button, not in it: a touch the button has taken is only ever offered to what surrounds it */}
      <View {...swipe.handlers} style={{ touchAction: 'pan-y' } as object}>
      <Pressable accessibilityLabel="Open player" onPress={() => { if (!justSwiped()) setPlayerOpen(true); }} style={[glass, s.mini, { overflow: 'hidden' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Animated.View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, transform: [{ translateX: swipe.x }] }}>
            <Enter key={'c' + current.id} off={!turn} x={turn * 26} y={0}><Art uri={current.art} seed={current.title} by={current.artist} size={48} radius={16} /></Enter>
            <Enter key={current.id} off={!turn} x={turn * 26} y={0} delay={40} style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={s.title}>{current.title}</Text>
              <Text numberOfLines={1} style={s.sub}>{current.artist}</Text>
            </Enter>
          </Animated.View>
          <Heart key={'h' + current.id} t={current} size={22} color={C.text} />
          <View style={{ marginLeft: 4, marginRight: 2 }}><PlayButton size={48} /></View>
        </View>
        <Progress />
      </Pressable>
      </View>
    </Enter>
  );
}

/** How far the song is, as a thin line along the bottom of the mini player. */
function Progress() {
  const duration = usePick((s) => s.duration), position = usePosition();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 26, right: 26, bottom: 2, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.18)' }}>
      <View style={{ width: `${duration > 0 ? Math.min(100, (position / duration) * 100) : 0}%`, height: 2, borderRadius: 1, backgroundColor: C.wave }} />
    </View>
  );
}

/** The full-screen player, sliding up over the whole app. Drawn last in the shell, not in a window of its own, so the video can sit in it. */
export function PlayerSheet() {
  const open = usePlayerOpen();
  const { height } = useWindowDimensions();
  const [y] = useState(() => new Animated.Value(1)); // 1 = below the screen
  const [shown, setShown] = useState(false);
  const [settled, setSettled] = useState(false);
  if (open && !shown) setShown(true);
  if (!open && settled) setSettled(false);
  useEffect(() => {
    if (!shown) return;
    const move = Animated.timing(y, { toValue: open ? 0 : 1, duration: open ? 280 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    move.start(({ finished }) => { if (finished) { if (open) setSettled(true); else setShown(false); } });
    return () => move.stop();
  }, [open, shown, y]);
  useEffect(() => (open ? pushBack(() => setPlayerOpen(false)) : undefined), [open]);
  useEffect(() => () => setPlayerOpen(false), []);
  if (!shown) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { zIndex: 20, elevation: 20, backgroundColor: C.bg, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [0, height] }) }] }]}>
      <NowPlaying settled={settled} onClose={() => setPlayerOpen(false)} />
    </Animated.View>
  );
}

/** A full-screen page that slides up. Its content only exists while it is open. */
function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: React.ReactNode }) {
  return <Modal visible={visible} animationType="slide" onRequestClose={onClose}>{visible && children}</Modal>;
}

/** The store's short messages; the shell's own are hidden behind a sheet. */
function Toast({ bottom }: { bottom: number }) {
  const message = usePick((s) => s.message);
  if (!message) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom, alignItems: 'center' }}><Enter key={message} scale={0.94}><Text numberOfLines={2} style={s.toast}>{message}</Text></Enter></View>;
}

/* ---------- Full-screen player ---------- */
function NowPlaying({ settled, onClose }: { /** it has finished sliding in */ settled: boolean; onClose: () => void }) {
  const { current, playing, preview, requestOpen, next, prev, hasVideo, videoOn, showVideo } = useStore('current', 'playing', 'preview', 'requestOpen', 'next', 'prev', 'hasVideo', 'videoOn', 'showVideo');
  const turn = useTurn();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [lyrics, setLyrics] = useState(false);
  const [queue, setQueue] = useState(false);
  const dismiss = useSwipe({ down: onClose });
  const cover = useSwipe({ left: next, right: prev });
  const video = useVideoOpen();
  const ready = useVideoReady();
  const inner = Math.min(width, 520) - 32;
  const header = 64;
  // the controls fill the screen except for a strip at the bottom, where the first card shows that there is more below
  const first = Math.max(520, height - insets.top - insets.bottom - header - 56);
  // The video takes the cover's place, and the place keeps its size, so nothing else on the page moves. YouTube needs at least 200.
  const art = Math.max(204, Math.min(inner - 34, first - 366));
  const vw = Math.min(width, 520, (art * 16) / 9), vh = Math.max(200, (vw * 9) / 16);
  const top = insets.top + header;
  useEffect(() => {
    if (settled) setVideoRect({ x: Math.round((width - vw) / 2), y: Math.round(top + 8 + (art - vh) / 2), w: Math.round(vw), h: Math.round(vh), clip: top });
    return () => setVideoRect(null);
  }, [settled, width, vw, vh, art, top]);
  useEffect(() => { videoScroll.setValue(0); return () => videoScroll.setValue(0); }, []);
  // The cover is full size while the music plays and steps back when it is paused.
  const up = playing || video;
  const [size] = useState(() => new Animated.Value(up ? 1 : 0.88));
  useEffect(() => {
    const a = Animated.spring(size, { toValue: up ? 1 : 0.88, friction: 7, tension: 55, useNativeDriver: Platform.OS !== 'web' });
    a.start();
    return () => a.stop();
  }, [up, size]);
  if (!current) return null;
  const openArtist = (c: Credit) => { onClose(); requestOpen('artist', current, c); };
  return (
    <Melt colors={softPair(current.title, 0.5)} style={{ flex: 1 }}>
      {/* the cover itself, out of focus, behind everything */}
      {!!current.art && <Enter key={'b' + current.id} y={0} ms={700} style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}><Image source={{ uri: artAt(current.art, 120) }} blurRadius={Platform.OS === 'web' ? 46 : 14} resizeMode="cover" style={{ position: 'absolute', left: -60, right: -60, top: -60, bottom: -60 }} /></Enter>}
      <LinearGradient pointerEvents="none" colors={['rgba(35,8,30,0.28)', 'rgba(35,8,30,0.6)', 'rgba(28,7,28,0.92)']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />
      <View {...dismiss.handlers} style={{ marginTop: insets.top, height: header, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Glass style={st.round}><IconBtn name="chevron-down" label="Close the player" size={24} color={C.text} onPress={onClose} /></Glass>
        <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
          <Text numberOfLines={1} style={{ color: C.text, fontWeight: '600', fontSize: 15 }}>{current.album || 'Playing now'}</Text>
        </View>
        <Glass style={st.round}><MoreButton t={current} size={24} color={C.text} nowPlaying /></Glass>
      </View>
      <Animated.ScrollView onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: videoScroll } } }], { useNativeDriver: Platform.OS !== 'web' })} scrollEventThrottle={16}
        showsVerticalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', paddingBottom: insets.bottom + 24 }}>
        <View style={{ width: inner, minHeight: first, justifyContent: 'space-between' }}>
          <Animated.View {...cover.handlers} style={[video && ready ? null : s.artShadow, { alignSelf: 'center', marginTop: 8, borderRadius: 44, transform: [{ translateX: cover.x }, { scale: size }], touchAction: 'pan-y' } as object]}>
            <Jump><View style={{ opacity: video && ready ? 0 : 1 }}><Enter key={current.id} off={!turn} x={turn * 90} y={0} scale={0.9} ms={460}><Art uri={current.art} seed={current.title} by={current.artist} size={art} radius={44} /></Enter></View></Jump>
            {video && !ready && playing && <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', borderRadius: 44, backgroundColor: 'rgba(27,15,38,0.45)' }]}><Loader size={40} /></View>}
          </Animated.View>
          <LiveLines key={current.id} onOpen={() => setLyrics(true)} />
          <View>
            <Glass style={{ borderRadius: 36, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Enter key={current.id} off={!turn} x={turn * 40} y={0} delay={60} style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: C.text, fontSize: 25, lineHeight: 30, fontFamily: F.display, letterSpacing: -0.6 }}>{current.title}</Text>
                <View style={{ marginTop: 2 }}><ArtistLinks t={current} style={{ color: '#F6E6EE', fontSize: 15 }} onOpen={openArtist} /></View>
              </Enter>
              {preview && <Text style={s.tag}>PREVIEW</Text>}
              <Heart key={'h' + current.id} t={current} size={24} color={C.text} box />
            </View>
            <View style={{ marginTop: 10 }}><PlayerControls /></View>
            </Glass>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 14 }}>
              <Tonal icon="reader-outline" label="Lyrics" onPress={() => setLyrics(true)} />
              <Tonal icon="list" label="Queue" onPress={() => setQueue(true)} />
              <DevicesButton tonal={(press, on) => <Tonal icon="phone-portrait-outline" label="Devices" on={on} onPress={press} />} />
              {hasVideo && <Tonal icon="videocam-outline" label="Video" short on={videoOn} onPress={() => showVideo(!videoOn)} />}
            </View>
          </View>
        </View>
        <View style={{ width: Math.min(width, 520) - 32, gap: 16 }}>
          <LyricsCard key={current.id} onOpen={() => setLyrics(true)} />
          <UpNextCard />
          <ArtistAbout key={current.artist} t={current} onOpen={openArtist} />
        </View>
      </Animated.ScrollView>
      <Toast bottom={insets.bottom + 16} />
      <LyricsModal visible={lyrics} onClose={() => setLyrics(false)} />
      <Sheet visible={queue} onClose={() => setQueue(false)}><MobileQueue onClose={() => setQueue(false)} /></Sheet>
    </Melt>
  );
}

/** One of the buttons under the player. */
function Tonal({ icon, label, onPress, on, short }: { icon: IconName; label: string; onPress: () => void; on?: boolean; /** only the picture */ short?: boolean }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ hovered }) => ({ flex: short ? undefined : 1, width: short ? 48 : undefined, height: 48, borderRadius: 16, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.amber : hovered ? '#5C2048' : '#4A1638' })}>
      <Icon name={icon} size={20} color={on ? C.onAmber : '#FFE9E2'} />
      {!short && <Text numberOfLines={1} style={{ color: on ? C.onAmber : '#FFE9E2', fontSize: 14, fontWeight: '600' }}>{label}</Text>}
    </Press>
  );
}
const st = StyleSheet.create({ round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' } });

const STEP = 10;
/** Two quick taps on the left or right half of the cover go 10 seconds back or on; every further tap 10 more. */
function Jump({ children }: { children: React.ReactNode }) {
  const { seek, duration } = useStore('seek', 'duration');
  const { width } = useWindowDimensions();
  const last = useRef({ at: 0, way: 0, by: 0, from: 0 });
  const [told, setTold] = useState(0); // seconds, as shown
  useEffect(() => (told ? after(700, () => setTold(0)) : undefined), [told]);
  const tap = (x: number) => {
    if (justSwiped()) return;
    const way = x < width / 2 ? -1 : 1, now = Date.now(), l = last.current, again = now - l.at < (l.by ? 700 : 320) && l.way === way;
    if (!again) { last.current = { at: now, way, by: 0, from: 0 }; return; }
    const by = l.by + STEP, from = l.by ? l.from : shown.get();
    last.current = { at: now, way, by, from };
    seek(Math.max(0, Math.min(duration > 1 ? duration - 1 : Infinity, from + way * by)));
    setTold(way * by);
  };
  return (
    <Pressable accessible={false} focusable={false} onPress={(e) => tap(e.nativeEvent.pageX)} style={{ cursor: 'auto' } as object}>
      {children}
      {told !== 0 && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, width: '50%', [told < 0 ? 'left' : 'right']: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Enter key={told < 0 ? 'back' : 'on'} y={0} scale={0.8} ms={160}>
            <Text accessibilityLiveRegion="polite" style={{ color: C.text, fontSize: 18, fontWeight: '800', backgroundColor: 'rgba(21,16,30,0.78)', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 18, paddingVertical: 12 }}>{told < 0 ? `−${-told} s` : `+${told} s`}</Text>
          </Enter>
        </View>
      )}
    </Pressable>
  );
}

function CardTitle({ children }: { children: string }) {
  return <Text style={{ color: C.text, fontSize: 17, fontFamily: F.displayB, letterSpacing: -0.2 }}>{children}</Text>;
}

/** The line being sung and the one after it, in the space between the cover and the title. Empty for a song without timed lyrics. */
function LiveLines({ onOpen }: { onOpen: () => void }) {
  const { lines, active } = useLyrics();
  const [room, setRoom] = useState(0);
  const [fade] = useState(() => new Animated.Value(1));
  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [active, fade]);
  const now = lines[active]?.text || '♪', then = lines[active + 1]?.text;
  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.height)} style={{ flex: 1, minHeight: 20, justifyContent: 'center' }}>
      {lines.length > 0 && room >= 40 && (
        <Pressable accessibilityLabel="Show lyrics" onPress={onOpen}>
          <Animated.View style={{ gap: 4, opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
            <Text numberOfLines={room >= 92 ? 2 : 1} style={{ color: C.text, fontSize: 22, lineHeight: 28, fontFamily: F.displayB, letterSpacing: -0.4 }}>{now}</Text>
            {!!then && room >= 66 && <Text numberOfLines={1} style={{ color: 'rgba(255,255,255,0.72)', fontSize: 17, lineHeight: 24, fontFamily: F.displayB, letterSpacing: -0.2 }}>{then}</Text>}
          </Animated.View>
        </Pressable>
      )}
    </View>
  );
}

/** The lines around the one being sung. Left out when the song has no lyrics. */
function LyricsCard({ onOpen }: { onOpen: () => void }) {
  const current = usePick((s) => s.current);
  const { data, lines, active } = useLyrics();
  if (!current || !data) return null;
  const from = Math.max(0, Math.min(active - 1, lines.length - 5));
  const shown = lines.length ? lines.slice(from, from + 5).map((l, i) => ({ text: l.text || '♪', on: from + i === active }))
    : data.plain.split('\n').filter((l) => l.trim()).slice(0, 5).map((text) => ({ text, on: false }));
  if (!shown.length) return null;
  return (
    <Pressable accessibilityLabel="Show lyrics" onPress={onOpen}>
      <LinearGradient colors={softPair(current.title, 0.6)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 32, padding: 20, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <CardTitle>Lyrics</CardTitle>
          <Icon name="expand-outline" size={18} color={C.text} />
        </View>
        {shown.map((l, i) => <Text key={from + i} style={{ fontSize: 20, lineHeight: 27, fontFamily: F.displayB, letterSpacing: -0.3, color: l.on ? C.text : 'rgba(247,241,255,0.55)' }}>{l.text}</Text>)}
      </LinearGradient>
    </Pressable>
  );
}

/** The next few songs. */
function UpNextCard() {
  const { queue, index, playList } = useStore('queue', 'index', 'playList');
  const coming = queue.slice(index + 1, index + 4);
  return (
    <View style={{ borderRadius: 32, paddingVertical: 16, backgroundColor: 'rgba(51,32,63,0.92)' }}>
      <View style={{ paddingHorizontal: 20, marginBottom: 4 }}><CardTitle>Up next</CardTitle></View>
      {coming.length === 0 && <Text style={[s.sub, { paddingHorizontal: 20, paddingVertical: 8 }]}>Finding songs you might like…</Text>}
      {coming.map((t, i) => <QueueRow key={t.id + i} t={t} active={false} playing={false} onPress={() => playList(queue, index + 1 + i)} right={<MoreButton t={t} />} />)}
    </View>
  );
}

function ArtistAbout({ t, onOpen }: { t: Track; onOpen: (c: Credit) => void }) {
  const c: Credit = artistCredits(t)[0] ?? { name: t.artist };
  const photo = useArtistPhoto(c.id, c.name);
  const [info, setInfo] = useState<ArtistInfo>({});
  useEffect(() => {
    let live = true;
    artistInfo(c.id || '', c.name).then((x) => { if (live) setInfo(x); }).catch(() => {});
    return () => { live = false; };
  }, [c.id, c.name]);
  if (!c.name) return null;
  return (
    <Pressable accessibilityLabel={`About ${c.name}`} onPress={() => onOpen(c)} style={{ flexDirection: 'row', gap: 16, borderRadius: 32, padding: 20, backgroundColor: 'rgba(51,32,63,0.92)' }}>
      <Art uri={photo} seed={c.name} size={84} round />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.sub, { marginTop: 0, fontWeight: '700' }]}>About the artist</Text>
        <Text numberOfLines={1} style={{ color: C.text, fontSize: 20, fontFamily: F.displayB, marginTop: 2 }}>{c.name}</Text>
        {!!info.subscribers && <Text style={s.sub}>{info.subscribers} subscribers</Text>}
        {!!info.about && <Text numberOfLines={4} style={[s.sub, { lineHeight: 19, marginTop: 6 }]}>{info.about}</Text>}
      </View>
    </Pressable>
  );
}

/* ---------- Queue ---------- */
const ROW = 62; // every row is this tall, so a drag can be turned into a number of places

/** The grip at the end of a queue row. */
function DragHandle({ onMove, onDrop }: { onMove: (dy: number) => void; onDrop: (dy: number | null) => void }) {
  const act = useRef({ onMove, onDrop });
  useEffect(() => { act.current = { onMove, onDrop }; });
  // eslint-disable-next-line react-hooks/refs -- the handlers run on touch, never while rendering
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => act.current.onMove(0),
    onPanResponderMove: (_e, g) => act.current.onMove(g.dy),
    onPanResponderRelease: (_e, g) => act.current.onDrop(g.dy),
    onPanResponderTerminate: () => act.current.onDrop(null),
  }), []);
  return (
    <View {...pan.panHandlers} accessibilityLabel="Drag to reorder" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', cursor: 'grab', touchAction: 'none' } as object}>
      <Icon name="reorder-two-outline" size={24} color={C.dim} />
    </View>
  );
}

function MobileQueue({ onClose }: { onClose: () => void }) {
  const { queue, index, current, playing, playList, removeFromQueue, moveQueue } = useStore('queue', 'index', 'current', 'playing', 'playList', 'removeFromQueue', 'moveQueue');
  const insets = useSafeAreaInsets();
  const dismiss = useSwipe({ down: onClose });
  const [drag, setDrag] = useState<{ qi: number; dy: number } | null>(null);
  const [adding, setAdding] = useState(false);
  const [searching, setSearching] = useState(false); // search results are showing instead of the queue
  const place = (qi: number, dy: number) => Math.max(index + 1, Math.min(queue.length - 1, qi + Math.round(dy / ROW)));
  const to = drag ? place(drag.qi, drag.dy) : -1;
  const drop = (qi: number, dy: number | null) => {
    setDrag(null);
    if (dy === null) return;
    const at = place(qi, dy);
    if (at !== qi) moveQueue(qi, at > qi ? at + 1 : at); // it goes in front of the row given
  };
  const row = (t: Track, qi: number) => {
    const held = drag?.qi === qi;
    // the rows it passes make room for it
    const shift = !drag || held ? 0 : qi > drag.qi && qi <= to ? -ROW : qi < drag.qi && qi >= to ? ROW : 0;
    return (
      <View key={t.id + qi} style={[{ height: ROW, justifyContent: 'center', transform: [{ translateY: held ? drag.dy : shift }] }, held && { zIndex: 2, elevation: 8, borderRadius: 18, backgroundColor: C.cardHover }]}>
        <QueueRow t={t} active={false} playing={false} onPress={() => playList(queue, qi)} right={
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <MoreButton t={t} onRemove={() => removeFromQueue(qi)} />
            <DragHandle onMove={(dy) => setDrag({ qi, dy })} onDrop={(dy) => drop(qi, dy)} />
          </View>} />
      </View>
    );
  };
  const coming = queue.map((t, qi) => ({ t, qi })).filter((x) => x.qi > index);
  const picked = coming.filter((x) => !x.t.auto), auto = coming.filter((x) => x.t.auto);
  const label = (text: string) => <Text style={{ color: C.text, fontSize: 16, fontFamily: F.displayB, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 6 }}>{text}</Text>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: insets.top }}>
      <View {...dismiss.handlers} style={{ height: 56, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 88, alignItems: 'flex-start' }}><IconBtn name="chevron-down" label="Close" size={28} color={C.text} onPress={onClose} /></View>
        <Text style={{ flex: 1, textAlign: 'center', color: C.text, fontSize: 17, fontFamily: F.displayB }}>Queue</Text>
        <View style={{ width: 88, flexDirection: 'row', justifyContent: 'flex-end' }}>
          {!!current && <RefreshQueue size={22} color={C.text} />}
          <IconBtn name={adding ? 'checkmark' : 'add'} label={adding ? 'Done' : 'Add songs'} size={24} color={adding ? C.green : C.text} onPress={() => { setAdding((v) => !v); setSearching(false); }} />
        </View>
      </View>
      {adding && <QueueSearch onSearching={setSearching} />}
      {!(adding && searching) && (
        <ScrollView style={{ flex: 1 }} scrollEnabled={!drag} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
          {!current ? <EmptyState icon="list" title="Your queue is empty" text="Play a song to start a queue." /> : (
            <>
              {label('Now playing')}
              <QueueRow t={current} active playing={playing} onPress={onClose} right={<></>} />
              {picked.length > 0 && label('Next in queue')}
              {picked.map((x) => row(x.t, x.qi))}
              {auto.length > 0 && label('Suggested for you')}
              {auto.map((x) => row(x.t, x.qi))}
              {coming.length === 0 && <Text style={[s.sub, { padding: 16 }]}>Finding songs you might like…</Text>}
            </>
          )}
        </ScrollView>
      )}
      <View style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: insets.bottom + 12, borderTopWidth: 1, borderTopColor: 'rgba(247,241,255,0.08)' }}><PlayerControls /></View>
      <Toast bottom={insets.bottom + 170} />
    </View>
  );
}
