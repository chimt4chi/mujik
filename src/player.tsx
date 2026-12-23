/** The phone player: the mini player above the tabs, the full-screen player it opens into, and the queue. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArtistInfo, Credit, Track, artistCredits, artistInfo } from './api';
import { pushBack } from './back';
import { DevicesButton } from './connect';
import { Icon } from './icon';
import { Loader } from './loading';
import { useStore } from './store';
import { setPlayerOpen, setVideoRect, usePlayerOpen, useVideoOpen, useVideoReady, videoScroll } from './video';
import {
  Art, ArtistLinks, C, EmptyState, F, IconBtn, LOADING, LyricsModal, MoreButton, QueueRow, QueueSearch, PlayButton, PlayerControls, Slider, VideoButton,
  fmt, s, softPair, tint, useArtistPhoto, useLyrics,
} from './ui';

/** Follows a finger sideways and reports a swipe; with `down`, also a downward one. The content springs back afterwards. */
function useSwipe(on: { left?: () => void; right?: () => void; down?: () => void }) {
  const act = useRef(on);
  useEffect(() => { act.current = on; });
  const [x] = useState(() => new Animated.Value(0));
  const pan = useMemo(() => {
    const back = () => Animated.spring(x, { toValue: 0, useNativeDriver: Platform.OS !== 'web' }).start();
    // eslint-disable-next-line react-hooks/refs -- the handlers run on touch, never while rendering
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => (Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5 && !!(act.current.left || act.current.right))
        || (!!act.current.down && g.dy > 14 && g.dy > Math.abs(g.dx) * 1.5),
      onPanResponderMove: (_e, g) => { if (act.current.left) x.setValue(g.dx * 0.6); },
      onPanResponderRelease: (_e, g) => {
        if (act.current.down && g.dy > 60 && g.dy > Math.abs(g.dx)) act.current.down();
        else if (g.dx < -60) act.current.left?.();
        else if (g.dx > 60) act.current.right?.();
        back();
      },
      onPanResponderTerminate: back,
    });
  }, [x]);
  return { x, handlers: pan.panHandlers };
}

export function MiniPlayer() {
  const { current, position, duration, seek, toggleFav, isFav, message, next, prev } = useStore();
  const open = usePlayerOpen();
  const swipedAt = useRef(0); // on web the end of a swipe also counts as a click
  const swiped = (go: () => void) => () => { swipedAt.current = Date.now(); go(); };
  const swipe = useSwipe({ left: swiped(next), right: swiped(prev) });
  if (!current) return !!message ? <Text style={s.toast}>{message}</Text> : null;
  return (
    <>
      {!!message && message !== LOADING && !open && <Text style={s.toast} numberOfLines={1}>{message}</Text>}
      {/* around the button, not in it: a touch the button has taken is only ever offered to what surrounds it */}
      <View {...swipe.handlers} style={{ touchAction: 'pan-y' } as object}>
      <Pressable accessibilityLabel="Open player" onPress={() => { if (Date.now() - swipedAt.current > 300) setPlayerOpen(true); }} style={[s.mini, { backgroundColor: '#2B2142', overflow: 'hidden' }]}>
        <View pointerEvents="none" style={{ position: 'absolute', left: -40, top: -40, width: 140, height: 140, borderRadius: 70, backgroundColor: tint(current.title), opacity: 0.2 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Animated.View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, transform: [{ translateX: swipe.x }] }}>
            <Art uri={current.art} seed={current.title} by={current.artist} size={46} radius={12} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={s.title}>{current.title}</Text>
              <Text numberOfLines={1} style={s.sub}>{current.artist}</Text>
            </View>
          </Animated.View>
          <IconBtn name={isFav(current) ? 'heart' : 'heart-outline'} color={isFav(current) ? C.green : C.text} onPress={() => toggleFav(current)} />
          <View style={{ marginLeft: 4, marginRight: 2 }}><PlayButton size={42} /></View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={s.time}>{fmt(position)}</Text>
          <Slider wave small label={(v) => fmt(v * duration)} value={duration > 0 ? position / duration : 0} onChange={(v) => { if (duration > 0) seek(v * duration); }} />
          <Text style={s.time}>{fmt(duration)}</Text>
        </View>
      </Pressable>
      </View>
    </>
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
  const { message } = useStore();
  if (!message || message === LOADING) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom, alignItems: 'center' }}><Text numberOfLines={2} style={s.toast}>{message}</Text></View>;
}

/* ---------- Full-screen player ---------- */
function NowPlaying({ settled, onClose }: { /** it has finished sliding in */ settled: boolean; onClose: () => void }) {
  const { current, playing, preview, toggleFav, isFav, requestOpen, next, prev } = useStore();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [lyrics, setLyrics] = useState(false);
  const [queue, setQueue] = useState(false);
  const dismiss = useSwipe({ down: onClose });
  const cover = useSwipe({ left: next, right: prev });
  const video = useVideoOpen();
  const ready = useVideoReady();
  const inner = Math.min(width, 520) - 48;
  const header = 56;
  // the controls fill the screen except for a strip at the bottom, where the first card shows that there is more below
  const first = Math.max(520, height - insets.top - insets.bottom - header - 56);
  // The video takes the cover's place, and the place keeps its size, so nothing else on the page moves. YouTube needs at least 200.
  const art = Math.max(204, Math.min(inner, first - 316));
  const vw = Math.min(width, 520, (art * 16) / 9), vh = Math.max(200, (vw * 9) / 16);
  const top = insets.top + header;
  useEffect(() => {
    if (settled) setVideoRect({ x: Math.round((width - vw) / 2), y: Math.round(top + 8 + (art - vh) / 2), w: Math.round(vw), h: Math.round(vh), clip: top });
    return () => setVideoRect(null);
  }, [settled, width, vw, vh, art, top]);
  useEffect(() => { videoScroll.setValue(0); return () => videoScroll.setValue(0); }, []);
  if (!current) return null;
  const openArtist = (c: Credit) => { onClose(); requestOpen('artist', current, c); };
  return (
    <LinearGradient colors={softPair(current.title, 0.5)} style={{ flex: 1 }}>
      <LinearGradient pointerEvents="none" colors={['rgba(21,16,30,0)', C.bg]} locations={[0.1, 0.8]} style={StyleSheet.absoluteFill} />
      <View {...dismiss.handlers} style={{ marginTop: insets.top, height: header, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' }}>
        <IconBtn name="chevron-down" size={28} color={C.text} onPress={onClose} />
        <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
          <Text style={{ color: 'rgba(247,241,255,0.65)', fontWeight: '800', fontSize: 11, letterSpacing: 1.2 }}>NOW PLAYING</Text>
          {!!current.album && <Text numberOfLines={1} style={{ color: C.text, fontWeight: '700', fontSize: 13, marginTop: 2 }}>{current.album}</Text>}
        </View>
        <MoreButton t={current} size={24} color={C.text} nowPlaying />
      </View>
      <Animated.ScrollView onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: videoScroll } } }], { useNativeDriver: Platform.OS !== 'web' })} scrollEventThrottle={16}
        showsVerticalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', paddingBottom: insets.bottom + 24 }}>
        <View style={{ width: inner, minHeight: first, justifyContent: 'space-between' }}>
          <Animated.View {...cover.handlers} style={[video && ready ? null : s.artShadow, { alignSelf: 'center', marginTop: 8, borderRadius: 24, transform: [{ translateX: cover.x }], touchAction: 'pan-y' } as object]}>
            <View style={{ opacity: video && ready ? 0 : 1 }}><Art uri={current.art} seed={current.title} by={current.artist} size={art} radius={24} /></View>
            {video && !ready && playing && <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: 'rgba(21,16,30,0.45)' }]}><Loader size={40} /></View>}
          </Animated.View>
          <LiveLines key={current.id} onOpen={() => setLyrics(true)} />
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: C.text, fontSize: 26, fontFamily: F.display, letterSpacing: -0.6 }}>{current.title}</Text>
                <View style={{ marginTop: 2 }}><ArtistLinks t={current} style={{ color: C.dim, fontSize: 16 }} onOpen={openArtist} /></View>
              </View>
              {preview && <Text style={s.tag}>PREVIEW</Text>}
              <IconBtn name={isFav(current) ? 'heart' : 'heart-outline'} size={28} color={isFav(current) ? C.green : C.text} onPress={() => toggleFav(current)} />
            </View>
            <View style={{ marginTop: 14 }}><PlayerControls /></View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginBottom: 14, marginHorizontal: -8 }}>
              <DevicesButton size={22} />
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <VideoButton size={22} />
                <IconBtn name="list" size={22} onPress={() => setQueue(true)} />
              </View>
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
    </LinearGradient>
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
            <Text numberOfLines={room >= 92 ? 2 : 1} style={{ color: C.text, fontSize: 19, lineHeight: 26, fontFamily: F.displayB, letterSpacing: -0.3 }}>{now}</Text>
            {!!then && room >= 66 && <Text numberOfLines={1} style={{ color: 'rgba(247,241,255,0.5)', fontSize: 16, lineHeight: 23, fontFamily: F.displayB, letterSpacing: -0.2 }}>{then}</Text>}
          </Animated.View>
        </Pressable>
      )}
    </View>
  );
}

/** The lines around the one being sung. Left out when the song has no lyrics. */
function LyricsCard({ onOpen }: { onOpen: () => void }) {
  const { current } = useStore();
  const { data, lines, active } = useLyrics();
  if (!current || !data) return null;
  const from = Math.max(0, Math.min(active - 1, lines.length - 5));
  const shown = lines.length ? lines.slice(from, from + 5).map((l, i) => ({ text: l.text || '♪', on: from + i === active }))
    : data.plain.split('\n').filter((l) => l.trim()).slice(0, 5).map((text) => ({ text, on: false }));
  if (!shown.length) return null;
  return (
    <Pressable accessibilityLabel="Show lyrics" onPress={onOpen}>
      <LinearGradient colors={softPair(current.title, 0.6)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 20, gap: 10 }}>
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
  const { queue, index, playList } = useStore();
  const coming = queue.slice(index + 1, index + 4);
  return (
    <View style={{ borderRadius: 24, paddingVertical: 16, backgroundColor: C.card }}>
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
    <Pressable accessibilityLabel={`About ${c.name}`} onPress={() => onOpen(c)} style={{ flexDirection: 'row', gap: 16, borderRadius: 24, padding: 20, backgroundColor: C.card }}>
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
  const { queue, index, current, playing, playList, removeFromQueue, moveQueue } = useStore();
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
        <IconBtn name="chevron-down" size={28} color={C.text} onPress={onClose} />
        <Text style={{ flex: 1, textAlign: 'center', color: C.text, fontSize: 17, fontFamily: F.displayB }}>Queue</Text>
        <IconBtn name={adding ? 'checkmark' : 'add'} size={24} color={adding ? C.green : C.text} onPress={() => { setAdding((v) => !v); setSearching(false); }} />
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
