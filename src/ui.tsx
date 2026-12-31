import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Animated, Easing, FlatList, Image, Linking, Modal, PixelRatio, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
  type ImageStyle, type PressableProps, type StyleProp, type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './icon';
import { setVideoOpen, useVideoOpen } from './video';
import { Glass, rowShape, useFloor } from './glass';
import { openFull, useRest } from './full';
import { Ghost, LinesGhost, Loader } from './loading';
import { Show, Enter, Pop, Press, Ring, SWIPED, Sparks, Turning, calm, justSwiped, useSwipe } from './motion';
import { useAt, usePosition } from './position';
import { addFiles, save, savedSize, unsave, useKept, useSaved } from './saved';
import { canKeep, canPick } from './files';
import { pushBack } from './back';
import { after } from './timers';
import { tapFeedback } from './feedback';
import { d, isTV } from './tv';
import { SCRIPT_NAMES, Script } from './translit';
import { TONGUES, Weights, setTongue, useMeaning } from './meaning';
import { LOOKS, LOOK_KEYS, setLook, useLook } from './looks';
import { Drift, SungLine, paceOf } from './sung';
import { artAt } from './art';
import { Download, follow, UserError, Credit, artistCredits, resolveArtistId, ArtistPage, Group, Playlist, SearchAll, Track, albumTracks, artistPage, artistPhoto, releaseTracks, findArtistId, playlistTracks, findCover, getLyrics, lyricScripts, lyricsIn, Lyrics, lyricsNow, findAudio, artistInfo, ArtistInfo, tasteSongs , SongStats, songStats, downloadLink, freeSongs } from './api';
import { peek, useIsOn, useLiked, useStore } from './store';
import { DevicesButton, deviceName, useConnect } from './connect';
import { ShareBody, ShareButton, ShareSheet, shareBack } from './ShareSheet';
import { canDraw } from './draw';
import { handLink } from './hand';
import { songLink } from './sent';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notForMe } from './taste';
import { addToPlaylist, createPlaylist, deletePlaylist, getPlaylists, removeFromPlaylist, usePlaylists } from './playlists';

/* ---------- Theme ---------- */
export const C = {
  // TVs keep their own, darker ones
  ...(isTV ? { bg: '#15101E', panel: '#1F1830', card: '#1F1830', cardHover: '#2B2142', row: '#2B2142', dim: '#A99DC4', faint: '#7F7399' }
    : { bg: '#1B0F26', panel: '#271734', card: '#2C1B39', cardHover: '#432D54', row: '#33203F', dim: '#CDBFE0', faint: '#9C8CB3' }),
  text: '#F7F1FF',
  green: '#FF6B5B', // coral: the main accent (name kept so every screen follows)
  amber: '#FFB547',
  mint: '#5CE0C0',
  pink: '#FF7EB6',
  onAmber: '#3A2100',
  /** the played part of the wave */ wave: isTV ? '#FF6B5B' : '#FFE7DF',
  rest: isTV ? '#4A3D6B' : 'rgba(255,255,255,0.3)',
};
export const F = { display: 'BricolageGrotesque_800ExtraBold', displayB: 'BricolageGrotesque_700Bold' };
const DUSK: [string, string][] = [['#FF6B5B', '#7A3BFF'], ['#FFB547', '#FF6B5B'], ['#6FB6FF', '#B79CFF'], ['#5CE0C0', '#2A6BFF'], ['#FF7EB6', '#FFB547'], ['#B79CFF', '#FF7EB6'], ['#6FB6FF', '#5CE0C0'], ['#FF6B5B', '#FFB547']];
export const duskPair = (seed: string) => DUSK[hash(seed) % DUSK.length];
/** The same two colours sunk into the background, for large surfaces (cards, tiles, covers) that would glare at full strength. */
export const sink = (hex: string, keep: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * keep + parseInt((isTV ? ['15', '10', '1E'] : ['1B', '0F', '26'])[(i - 1) / 2], 16) * (1 - keep)).toString(16).padStart(2, '0')).join('');
export const softPair = (seed: string, keep = 0.45): [string, string] => { const [a, b] = duskPair(seed); return [sink(a, keep), sink(b, keep * 0.7)]; };
const NATIVE = Platform.OS !== 'web';
export const useWide = () => useWindowDimensions().width >= 900;
export type IconName = keyof typeof Ionicons.glyphMap;
/** The app icon (drawn by scripts/make-icons.ps1). */
export const AppMark = ({ size, style }: { size: number; style?: StyleProp<ImageStyle> }) =>
  <Image accessibilityLabel="Mujik" source={require('../assets/logo.png')} style={[{ width: size, height: size }, style]} />;
/** A colour of the evening sky, from violet (0) over pink and coral to amber (1). */
const SKY = [[183, 156, 255], [255, 126, 182], [255, 107, 91], [255, 181, 71]];
export const sky = (p: number) => { const i = Math.min(2, Math.floor(p * 3)); return `rgb(${SKY[i].map((c, k) => Math.round(c + (SKY[i + 1][k] - c) * (p * 3 - i))).join(',')})`; };
const WAVE = [3, 6, 4, 9, 5, 11, 7, 12, 6, 10, 5, 8, 4, 3];
/** The line of sound under the maker's name; it rises when it appears. `u` is its scale. */
export function NameWave({ u, wait = 0 }: { u: number; wait?: number }) {
  const [rise] = useState(() => new Animated.Value(0));
  useEffect(() => { Animated.timing(rise, { toValue: 1, duration: 1100, delay: wait, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE }).start(); }, [rise, wait]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 * u, height: 12 * u }}>
      {WAVE.map((h, i) => (
        <Animated.View key={i} style={{
          width: 2.5 * u, height: h * u, borderRadius: 2 * u, backgroundColor: sky(i / (WAVE.length - 1)), transformOrigin: 'bottom',
          transform: [{ scaleY: rise.interpolate({ inputRange: [i * 0.04, i * 0.04 + 0.45], outputRange: [0.15, 1], extrapolate: 'clamp' }) }],
        }} />
      ))}
    </View>
  );
}
/** The maker's signature: the name in the colours of the sky over a line of sound, and whom the app is for. */
export function Signature({ style }: { style?: StyleProp<ViewStyle> }) {
  const u = isTV ? d(100) / 100 : 1;
  return (
    <View accessible accessibilityLabel="Rohit made this for people who live in headphones" style={[{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 * u }, style]}>
      <View style={{ alignItems: 'center', gap: 3 * u }}>
        <Text style={{ fontSize: 27 * u, lineHeight: 30 * u, fontFamily: F.display, letterSpacing: -0.6 * u }}>
          {[...'Rohit'].map((c, i) => <Text key={i} style={{ color: sky(i / 4) }}>{c}</Text>)}
        </Text>
        <NameWave u={u} />
      </View>
      <Text style={{ color: C.dim, fontSize: 12.5 * u, lineHeight: 18 * u }}>made this for people{'\n'}who live in headphones</Text>
    </View>
  );
}

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const tint = (seed: string) => duskPair(seed)[0];

export const fmt = (s: number) => (isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

/* ---------- Artwork (generated tile when there is no cover) ---------- */
/** A cover for a place this large. (Three dots to a point, as on some phones, look no better here than two.) */
const forPlace = (u: string, size: number) => {
  const px = size > 200 ? 0 : [120, 226, 302].find((x) => x >= size * Math.min(PixelRatio.get(), 2) * 0.9);
  return px ? artAt(u, px) : u;
};
export function Art({ uri: own, size, seed = '', by, round, radius }: { uri?: string; size: number; seed?: string; round?: boolean; radius?: number;
  /** The artist, for a song: lets a missing cover be looked up by name. */
  by?: string }) {
  // Which uri failed to load, so a new uri is tried again without an effect.
  const [failed, setFailed] = useState('');
  const missing = !!by && (!own || failed === own);
  const [found, setFound] = useState({ key: '', uri: '' });
  const key = `${seed}|${by}`;
  useEffect(() => {
    if (!missing) return;
    let live = true;
    findCover(seed, by!).then((u) => live && u && setFound({ key, uri: u }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missing, key]);
  const uri = missing && found.key === key ? found.uri : own;
  const r = round ? size / 2 : (radius ?? Math.round(size * 0.22));
  if (uri && failed !== uri) {
    const box = { width: size, height: size, borderRadius: r, backgroundColor: C.cardHover }, small = artAt(uri, 120);
    const fits = forPlace(uri, size), src = failed === fits ? uri : fits; // not to be had in this size: the usual one
    const cover = <Image source={{ uri: src }} onError={() => setFailed(src)} style={size > 200 ? StyleSheet.absoluteFill : box} />;
    if (size <= 200) return cover;
    // the small one from the list is here already: it stands in until the large one has loaded
    return <View style={[box, { overflow: 'hidden' }]}>{small !== uri && <Image source={{ uri: small }} style={StyleSheet.absoluteFill} />}{cover}</View>;
  }
  return (
    <LinearGradient colors={softPair(seed, 0.65)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <View style={{ position: 'absolute', right: -size * 0.28, top: -size * 0.28, width: size * 0.8, height: size * 0.8, borderRadius: size * 0.4, borderWidth: size * 0.14, borderColor: 'rgba(255,255,255,0.1)' }} />
      <Icon name={round ? 'person' : 'musical-notes'} size={size * 0.36} color="rgba(247,241,255,0.7)" />
    </LinearGradient>
  );
}

/* ---------- Small pieces ---------- */
export function IconBtn({ name, label, onPress, size = 22, color = C.dim, style, pop }: { name: IconName; label?: string; onPress: () => void; size?: number; color?: string; style?: object; /** another icon jumps into its place */ pop?: boolean }) {
  return (
    <Pressable accessibilityLabel={label} onPress={onPress} hitSlop={8} style={({ pressed }: any) => [s.iconBtn, { opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.85 : 1 }] }, style]}>
      {({ hovered }: any) => {
        const icon = <Icon name={name} size={size} color={hovered ? C.text : color} />;
        return pop ? <Pop k={name}>{icon}</Pop> : icon;
      }}
    </Pressable>
  );
}
/** The heart of a song. Liking it makes the heart jump and throws off a few sparks. */
export function Heart({ t, size = 20, color = C.dim, box }: { t: Track; size?: number; /** while it is not liked */ color?: string; /** as a button with a ground of its own */ box?: boolean }) {
  const { toggleFav } = useStore('toggleFav');
  const on = useLiked(t);
  const [burst, setBurst] = useState(0);
  return (
    <View>
      {burst > 0 && <Sparks key={burst} size={size * 1.35} done={() => setBurst(0)} />}
      <IconBtn pop label={on ? 'Remove from Liked Songs' : 'Add to Liked Songs'} name={on ? 'heart' : 'heart-outline'} size={size} color={on ? (box ? C.onAmber : C.green) : color}
        style={box ? { width: 48, height: 48, borderRadius: 16, backgroundColor: on ? C.amber : 'rgba(255,255,255,0.12)' } : undefined}
        onPress={() => { if (!on) setBurst((n) => n + 1); tapFeedback(true); toggleFav(t); }} />
    </View>
  );
}

export function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Press onPress={onPress} style={({ hovered }) => [s.pill, active ? { backgroundColor: C.amber, borderColor: C.amber } : hovered && { backgroundColor: 'rgba(247,241,255,0.1)' }]}>
      <Text style={{ color: active ? C.onAmber : C.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Press>
  );
}

export function GreenPlay({ onPress, size = 48, icon = 'play' }: { onPress: () => void; size?: number; icon?: IconName }) {
  return (
    <Press depth={0.9} onPress={onPress} style={({ hovered }) => [
      { width: size, height: size, borderRadius: size * 0.33, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
      hovered && { transform: [{ scale: 1.06 }] },
    ]}>
      <Pop k={icon}><Icon name={icon} size={size * 0.5} color="#1A0F14" style={icon === 'play' ? { marginLeft: size * 0.05 } : undefined} /></Pop>
    </Press>
  );
}

export function Equalizer({ active }: { active: boolean }) {
  const [bars] = useState(() => [0, 1, 2].map(() => new Animated.Value(0.3)));
  useEffect(() => {
    if (!active) return;
    const loops = bars.map((v, i) =>
      Animated.loop(Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 380 + i * 110, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
        Animated.timing(v, { toValue: 0.25, duration: 380 + i * 90, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      ])));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, bars]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 14 }}>
      {bars.map((v, i) => <Animated.View key={i} style={{ width: 3, height: 14, backgroundColor: C.green, transform: [{ scaleY: v }] }} />)}
    </View>
  );
}

export function Skeleton({ rows = 8 }: { rows?: number }) {
  const [o] = useState(() => new Animated.Value(0.3));
  useEffect(() => {
    const l = Animated.loop(Animated.sequence([
      Animated.timing(o, { toValue: 0.7, duration: 700, useNativeDriver: NATIVE }),
      Animated.timing(o, { toValue: 0.3, duration: 700, useNativeDriver: NATIVE }),
    ]));
    l.start(); return () => l.stop();
  }, [o]);
  return (
    <View style={{ paddingTop: 8 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <Animated.View key={i} style={[s.trackRow, { opacity: o }]}>
          <View style={{ width: 44, height: 44, borderRadius: 4, backgroundColor: C.cardHover }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ height: 12, width: `${50 + ((i * 13) % 35)}%`, borderRadius: 6, backgroundColor: C.cardHover }} />
            <View style={{ height: 10, width: '30%', borderRadius: 5, backgroundColor: '#222' }} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <Enter style={{ alignItems: 'center', padding: 40, gap: 10 }}>
      <Enter scale={0.6} y={0} ms={520} spring>
        <LinearGradient colors={softPair(title, 0.6)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 88, height: 88, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: 8 }}>
          <Icon name={icon} size={34} color={C.text} />
        </LinearGradient>
      </Enter>
      <Text style={{ color: C.text, fontSize: 24, fontFamily: F.display, letterSpacing: -0.6, textAlign: 'center' }}>{title}</Text>
      {!!text && <Text style={{ color: C.dim, textAlign: 'center', lineHeight: 21, maxWidth: 360 }}>{text}</Text>}
    </Enter>
  );
}

/* ---------- Home: quick picks + cards + shelves ---------- */
/** Looks a song up as soon as the finger is down, if it has to be looked up at all. */
const warm = (t: Track) => () => { void findAudio(t).catch(() => {}); };

export function QuickPick({ t, onPress }: { t: Track; onPress: () => void }) {
  const on = useIsOn(t.id), active = on > 0, playing = on > 1, tall = useWide() ? 76 : 64;
  const { hold, sheet } = useSongMenu({ t });
  return (
    <>
    <Press onPressIn={warm(t)} onPress={onPress} {...hold(true)} style={({ hovered }) => [s.quick, { height: tall, backgroundColor: sink(duskPair(t.title)[0], hovered ? 0.42 : 0.3) }]}>
      {({ hovered }: any) => (
        <>
          <Art uri={t.art} seed={t.title} by={t.artist} size={tall} radius={0} />
          <Text numberOfLines={2} style={[s.quickTitle, active && { color: C.amber }]}>{t.title}</Text>
          {active && playing ? <View style={{ marginRight: 14 }}><Equalizer active /></View>
            : hovered ? <Enter x={10} y={0} ms={220} style={{ marginRight: 8 }}><GreenPlay size={36} onPress={onPress} /></Enter> : null}
        </>
      )}
    </Press>
    {sheet}
    </>
  );
}

export function Card({ title, sub, art, round, onPress, size: own, track }: {
  title: string; sub: string; art?: string; round?: boolean; onPress: () => void; size?: number; /** the song it stands for */ track?: Track;
}) {
  const wide = useWide(), size = own ?? (wide ? 168 : 148);
  const on = useIsOn(track?.id ?? ''), active = on > 0, playing = on > 1;
  const { hold, sheet } = useSongMenu(track ? { t: track } : null);
  return (
    <>
    <Press depth={0.97} onPressIn={track && warm(track)} onPress={onPress} {...hold(true)} style={({ hovered }) => [s.card, { width: size }]}>
      {({ hovered }: any) => (
        <>
          <View style={[s.cover, hovered && { transform: [{ translateY: -4 }, { scale: 1.02 }] }]}>
            <Art uri={art} seed={title} by={track?.artist} size={size} round={round} radius={wide ? 36 : 32} />
            {(hovered || active) && (
              <Enter y={12} ms={240} style={s.cardPlay}>
                <GreenPlay size={44} onPress={onPress} icon={active && playing ? 'pause' : 'play'} />
              </Enter>
            )}
            {!!track && (
              <View style={{ position: 'absolute', top: 8, right: 8, borderRadius: 20, backgroundColor: 'rgba(38,16,46,0.72)', opacity: hovered || Platform.OS !== 'web' ? 1 : 0 }}><MoreButton t={track} /></View>
            )}
          </View>
          <Text numberOfLines={1} style={[s.cardTitle, active && { color: C.green }]}>{title}</Text>
          <Text numberOfLines={2} style={s.cardSub}>{sub}</Text>
        </>
      )}
    </Press>
    {sheet}
    </>
  );
}

export function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <Enter y={8}><Text style={s.shelfTitle}>{title}</Text></Enter>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 6, gap: 14 }}>
        {/* the cards that can be seen at first arrive one after another */}
        {React.Children.toArray(children).map((card, i) => <Enter key={(card as React.ReactElement).key} i={i} off={i > 8} x={22} y={0}>{card}</Enter>)}
      </ScrollView>
    </View>
  );
}

/* ---------- Track row (flat list like Spotify) ---------- */
/** Lets any row inside a Browser open an artist page. */
const ArtistNav = React.createContext<{ artist: (name: string, id?: string, full?: string) => void; album: (t: Track) => void }>({ artist: () => {}, album: () => {} });

/* ---------- Song menu (the three dots) ---------- */
/** Set by a page that shows one of the listener's own playlists, so rows can offer "Remove from this playlist". */
const PlaylistCtx = React.createContext<string | null>(null);
/** True on search results: playing a song there starts a radio (the song, then songs like it) instead of queueing the other results. */
const RadioCtx = React.createContext(false);

/** Name box that creates a playlist (optionally starting with a song). */
/** Text field used by every form: rounded, with a coral ring while focused. */
export function Field({ style, ...props }: React.ComponentProps<typeof TextInput>) {
  const [on, setOn] = useState(false);
  return <TextInput placeholderTextColor={C.faint} {...props}
    onFocus={(e) => { setOn(true); props.onFocus?.(e); }} onBlur={(e) => { setOn(false); props.onBlur?.(e); }}
    style={[{ color: C.text, fontSize: 15, backgroundColor: C.cardHover, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 13, borderWidth: 1.5, borderColor: on ? C.green : 'rgba(247,241,255,0.08)' }, { outlineStyle: 'none' } as object, style]} />;
}

export function NewPlaylistBox({ first, onCreated, autoFocus }: { first?: Track; onCreated?: (id: string) => void; autoFocus?: boolean }) {
  const [name, setName] = useState('');
  const go = () => { const id = createPlaylist(name, first); setName(''); onCreated?.(id); };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginVertical: 10 }}>
      <Field value={name} onChangeText={setName} onSubmitEditing={go} autoFocus={autoFocus} placeholder="New playlist name" style={{ flex: 1, minWidth: 0 }} />
      <Pressable onPress={go} style={{ backgroundColor: C.green, borderRadius: 16, paddingHorizontal: 20, paddingVertical: 14 }}>
        <Text style={{ color: '#1A0F14', fontWeight: '800', fontSize: 13 }}>Create</Text>
      </Pressable>
    </View>
  );
}

function MenuItem({ icon, label, onPress, color = C.text }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} style={({ hovered, pressed }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, marginHorizontal: 8, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 14 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }, pressed && s.pressed]}>
      <Icon name={icon} size={20} color={color === C.text ? C.dim : color} />
      <Text numberOfLines={1} style={{ color, fontSize: 15, fontWeight: '600', flex: 1 }}>{label}</Text>
    </Pressable>
  );
}

/** Keeps the song on this device when its artist allows that; otherwise the listener can put in a file of their own. The link is looked up as the menu opens. */
function DownloadItem({ t, done }: { t: Track; done: (msg: string) => void }) {
  const { notify } = useStore('notify');
  const kept = useKept(t.id);
  const [link, setLink] = useState<Download | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (kept === 'yes') return;
    let on = true;
    downloadLink(t).then((l) => { if (on) setLink(l); }).catch(() => { if (on) { setFailed(true); setLink(null); } });
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the song decides
  }, [t.id]);
  if (kept === 'yes') return <MenuItem icon="trash-outline" label="Remove download" onPress={() => { void unsave(t.id); done('Removed from this device'); }} />;
  if (kept === 'coming') return <MenuItem icon="download-outline" color={C.dim} label="Downloading…" onPress={() => {}} />;
  const keep = (work: Promise<unknown>, msg: string) => { done(msg); work.then((n) => { if (n !== 0) notify('Downloaded. It plays without internet now.'); }, () => notify(`Couldn’t save “${t.title}”. Try again in a moment.`)); };
  if (link && !canKeep) return <MenuItem icon="download-outline" label="Download" onPress={() => { Linking.openURL(link.file).then(() => done('Downloading…'), () => done('The download could not be started.')); }} />;
  if (link) return (
    <>
      <MenuItem icon="download-outline" label="Download" onPress={() => keep(save(t, link.keep), 'Downloading…')} />
      {Platform.OS === 'web' && <MenuItem icon="cloud-download-outline" label="Save as a file" onPress={() => { Linking.openURL(link.file).then(() => done('Saving the file…'), () => done('The download could not be started.')); }} />}
    </>
  );
  if (link === undefined) return <MenuItem icon="download-outline" color={C.dim} label="Checking for a download…" onPress={() => {}} />;
  return (
    <>
      <MenuItem icon="download-outline" color={C.dim} label={failed ? 'Download: couldn’t check' : 'No free download of this song'}
        onPress={() => done(failed ? 'Couldn’t check for a download. Try again in a moment.' : 'Its artist doesn’t offer it as a download. If you have the file, you can add it.')} />
      {canPick && <MenuItem icon="add-circle-outline" label="Add your own file" onPress={() => keep(Platform.OS === 'web' ? addFiles(t) : new Promise((r) => setTimeout(r, 500)).then(() => addFiles(t)), '')} />}
    </>
  );
}

/** "⋯" button: add to queue, play next, add to one of your playlists (or a new one), like. */
export function MoreButton({ size = 20, color, ...menu }: MenuFor & { size?: number; color?: string }) {
  const { show, sheet } = useSongMenu(menu);
  return <><IconBtn name="ellipsis-horizontal" label="More" size={size} color={color} onPress={show} />{sheet}</>;
}
/** The menu of a song. Every row has one, so it is only made once it is wanted. `hold`: what opens it on the song itself, a long press or the right mouse button. */
function useSongMenu(menu: MenuFor | null) {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const show = () => { setUsed(true); setOpen(true); };
  const hold = (touch: boolean) => (!menu ? null : { ...(touch ? { onLongPress: () => { tapFeedback(true); show(); }, delayLongPress: 380 } : null), ...(Platform.OS === 'web' ? { onContextMenu: (e: any) => { e.preventDefault(); show(); } } : null) } as object);
  return { show, hold, sheet: used && menu ? <SongMenu {...menu} open={open} onClose={() => setOpen(false)} /> : null };
}
/** A row that stands for a song. On a phone, a swipe to the right queues it and one to the left likes it; held down, it opens its menu. */
function SongPress({ menu, wide, onPress, style, children }: { menu: MenuFor; wide: boolean; onPress: () => void; style: PressableProps['style']; children: PressableProps['children'] }) {
  const { t } = menu;
  const { enqueue, toggleFav, notify } = useStore('enqueue', 'toggleFav', 'notify');
  const { hold, sheet } = useSongMenu(menu);
  const [moved, setMoved] = useState(false); // nothing is drawn behind a row that was never swiped
  const like = () => { const had = peek().favs.some((f) => f.id === t.id); tapFeedback(true); toggleFav(t); notify(had ? 'Removed from Liked Songs' : 'Added to Liked Songs'); };
  const swipe = useSwipe({ right: () => enqueue(t), left: like, begin: () => setMoved(true) });
  const row = <Pressable onPressIn={warm(t)} onPress={() => { if (!justSwiped()) onPress(); }} {...hold(!wide)} style={style}>{children}</Pressable>;
  if (wide) return <>{row}{sheet}</>;
  return (
    <View {...swipe.handlers} style={{ touchAction: 'pan-y' } as object}>
      {moved && <Behind t={t} x={swipe.x} />}
      <Animated.View style={{ transform: [{ translateX: swipe.x }] }}>{row}</Animated.View>
      {sheet}
    </View>
  );
}
/** What a swiped row uncovers. Each sign is complete at the point where letting go does it. */
function Behind({ t, x }: { t: Track; x: Animated.Value }) {
  const liked = useLiked(t);
  const at = (from: number) => ({ opacity: x.interpolate({ inputRange: [0, SWIPED].map((v) => v * from).sort((a, b) => a - b), outputRange: from > 0 ? [0, 1] : [1, 0], extrapolate: 'clamp' }) });
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 22 }]}>
      <Animated.View style={at(1)}><Icon name="list" size={24} color={C.green} /></Animated.View>
      <Animated.View style={at(-1)}><Icon name={liked ? 'heart' : 'heart-outline'} size={24} color={C.green} /></Animated.View>
    </View>
  );
}
type MenuFor = { t: Track; /** for the song on the player: it is already playing, and has its own heart */ nowPlaying?: boolean; onRemove?: () => void };
function SongMenu({ t, nowPlaying, onRemove, open, onClose }: MenuFor & { open: boolean; onClose: () => void }) {
  const { enqueue, playNext, toggleFav, notify, removeFromQueue, next } = useStore('enqueue', 'playNext', 'toggleFav', 'notify', 'removeFromQueue', 'next');
  const fav = useLiked(t);
  const inList = React.useContext(PlaylistCtx);
  const lists = usePlaylists();
  const [view, setView] = useState<'main' | 'playlists' | 'share'>('main');
  const close = () => { onClose(); setView('main'); };
  const done = (msg: string) => { close(); notify(msg); };
  return (
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => { if (view !== 'share' || !shareBack()) close(); }}>
        {view === 'share' ? <ShareBody t={t} onClose={close} /> : (
        <Pressable onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <Enter y={24} scale={0.94} ms={300} style={{ width: '100%', maxWidth: 340, maxHeight: '80%' }}>
          <Pressable onPress={() => {}} style={{ flexShrink: 1, backgroundColor: C.panel, borderRadius: 28, overflow: 'hidden', paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(247,241,255,0.1)' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
              {view === 'playlists' && <IconBtn name="chevron-back" size={22} color={C.text} onPress={() => setView('main')} style={{ width: 28, height: 28 }} />}
              <Art uri={t.art} seed={t.title} by={t.artist} size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={s.title}>{t.title}</Text>
                <Text numberOfLines={1} style={s.sub}>{view === 'playlists' ? 'Add to playlist' : t.artist}</Text>
              </View>
            </View>
            {view === 'main' ? (
              <View style={{ paddingVertical: 6 }}>
                {!nowPlaying && <MenuItem icon="list" label="Add to queue" onPress={() => { enqueue(t); close(); }} />}
                {!nowPlaying && <MenuItem icon="play-skip-forward" label="Play next" onPress={() => { playNext(t); close(); }} />}
                <MenuItem icon="add-circle-outline" label="Add to playlist" onPress={() => setView('playlists')} />
                {!nowPlaying && <MenuItem icon={fav ? 'heart' : 'heart-outline'} label={fav ? 'Remove from Liked Songs' : 'Add to Liked Songs'} onPress={() => { tapFeedback(true); toggleFav(t); close(); }} color={fav ? C.green : C.text} />}
                <MenuItem icon="share-outline" label="Share" onPress={() => { if (canDraw) setView('share'); else void handLink(t.title, t.artist, songLink(t)).then(close, close); }} />
                <DownloadItem t={t} done={done} />
                <MenuItem icon="thumbs-down-outline" label="Not for me" onPress={() => {
                  void notForMe(t);
                  const { queue, index } = peek(), i = queue.findIndex((x, j) => j > index && x.id === t.id);
                  if (i > 0) removeFromQueue(i);
                  if (nowPlaying) next();
                  done('Got it. You’ll hear less like this.');
                }} />
                {!!onRemove && <MenuItem icon="close-circle-outline" label="Remove from queue" onPress={() => { onRemove(); close(); }} />}
                {!!inList && <MenuItem icon="trash-outline" label="Remove from this playlist" onPress={() => { removeFromPlaylist(inList, t.id); close(); }} />}
              </View>
            ) : (
              <ScrollView style={{ maxHeight: 360 }}>
                <NewPlaylistBox first={t} onCreated={() => done('Added to your new playlist')} />
                {lists.map((p) => {
                  const has = p.tracks.some((x) => x.id === t.id);
                  return <MenuItem key={p.id} icon={has ? 'checkmark-circle' : 'musical-notes-outline'} label={`${p.name}  ·  ${p.tracks.length}`}
                    color={has ? C.green : C.text} onPress={() => { if (!has) addToPlaylist(p.id, t); done(has ? `Already in “${p.name}”` : `Added to “${p.name}”`); }} />;
                })}
              </ScrollView>
            )}
          </Pressable>
          </Enter>
        </Pressable>
        )}
      </Modal>
  );
}
function AlbumLink({ t }: { t: Track }) {
  const open = React.useContext(ArtistNav).album;
  const can = !!t.album && !!(t.rgId || t.releaseId);
  return (
    <Pressable disabled={!can} onPress={(e: any) => { e?.stopPropagation?.(); open(t); }} style={{ flex: 1.4, minWidth: 0 }}>
      {({ hovered }: any) => <Text numberOfLines={1} style={[s.sub, { marginTop: 0 }, can && hovered && { color: C.text, textDecorationLine: 'underline' }]}>{t.album}</Text>}
    </Pressable>
  );
}

/** One link per credited artist ("Jessie J, Ariana Grande & Nicki Minaj" -> three links), with the credit's own separators between them. */
export function ArtistLinks({ t, style, onOpen }: { t: Track; style: any; onOpen: (c: Credit) => void }) {
  const credits = artistCredits(t);
  if (!credits.length) return <Text numberOfLines={1} style={style}>{t.artist}</Text>;
  return (
    <View style={{ flexDirection: 'row', alignSelf: 'flex-start', maxWidth: '100%', minWidth: 0, overflow: 'hidden' }}>
      {credits.map((c, i) => (
        <React.Fragment key={c.name + i}>
          <Pressable onPress={(e: any) => { e?.stopPropagation?.(); onOpen(c); }} style={{ flexShrink: 1, minWidth: 0 }}>
            {({ hovered }: any) => <Text numberOfLines={1} style={[style, hovered && { color: C.text, textDecorationLine: 'underline' }]}>{c.name}</Text>}
          </Pressable>
          {!!c.join && i < credits.length - 1 && <Text style={[style, { flexShrink: 0 }]}>{c.join}</Text>}
        </React.Fragment>
      ))}
    </View>
  );
}

function ArtistLink({ t, style }: { t: Track; style: any }) {
  const open = React.useContext(ArtistNav).artist;
  return <ArtistLinks t={t} style={style} onOpen={(c) => open(c.name, c.id, t.artist)} />;
}

function useSongStats(t: Track) {
  const [stats, setStats] = useState<SongStats | null>(null);
  useEffect(() => {
    let live = true;
    setStats(null);
    songStats(t).then((x) => { if (!live) return; if (!t.ms) t.ms = x.ms; setStats(x); }).catch(() => {});
    return () => { live = false; };
  }, [t]);
  return stats;
}

const TrackRow = memo(function TrackRow({ t, i, tracks, wide, n = tracks.length }: { t: Track; i: number; tracks: Track[]; wide: boolean; /** how many rows are shown */ n?: number }) {
  const stats = useSongStats(t);
  const { playList, playRadio } = useStore('playList', 'playRadio');
  const radio = React.useContext(RadioCtx);
  const on = useIsOn(t.id), active = on > 0, playing = on > 1;
  const fav = useLiked(t);
  return (
    <SongPress menu={{ t }} wide={wide} onPress={() => (radio ? playRadio(t) : playList(tracks, i))} style={({ hovered, pressed }: any) => [s.trackRow, s.tonal, rowShape(!i, i === n - 1), (hovered || pressed) && { backgroundColor: C.cardHover }]}>
      {({ hovered }: any) => (
        <>
          {wide && (
            <View style={{ width: 28, alignItems: 'center' }}>
              {hovered ? <Icon name="play" size={16} color={C.text} />
                : active && playing ? <Equalizer active />
                : <Text style={{ color: active ? C.green : C.dim, fontSize: 15 }}>{i + 1}</Text>}
            </View>
          )}
          <View>
            <Art uri={t.art} seed={t.title} by={t.artist} size={44} />
            {!wide && active && playing && (
              <View style={s.eqOverlay}><Equalizer active /></View>
            )}
          </View>
          <View style={{ flex: 2, minWidth: 0 }}>
            <Text numberOfLines={1} style={[s.title, active && { color: C.green }]}>{t.title}</Text>
            <View style={s.under}><Mark id={t.id} /><View style={{ flex: 1, minWidth: 0 }}><ArtistLink t={t} style={s.sub} /></View></View>
          </View>
          {wide && <AlbumLink t={t} />}
          {(wide || !!stats?.plays) && <Text style={[s.sub, { marginTop: 0, minWidth: wide ? 110 : 0, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>{stats?.plays ? `${stats.plays}${wide ? ' plays' : ''}` : ''}</Text>}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 2, ...(wide ? { width: 134 } : null) }}>
            {(hovered || fav || !wide) && <Heart t={t} />}
            {/* always mounted, only faded: unmounting would close the menu, since opening it moves the pointer off the row */}
            <View style={{ opacity: hovered || !wide ? 1 : 0 }}><MoreButton t={t} /></View>
            {wide && <Text style={[s.sub, { width: 46, textAlign: 'right', marginTop: 0 }]}>{t.ms ? fmt(t.ms / 1000) : ''}</Text>}
          </View>
        </>
      )}
    </SongPress>
  );
});

/** A song in search results: cover, title and artist. Everything else waits for the pointer or the menu. */
export function SongRow({ t, first, last }: { t: Track; /** its place in the group of rows */ first: boolean; last: boolean }) {
  const { playRadio } = useStore('playRadio');
  const wide = useWide();
  const on = useIsOn(t.id), active = on > 0, playing = on > 1;
  const fav = useLiked(t);
  // Tracked on the row's own box: a Pressable stops counting as hovered while the pointer is on a button inside it.
  const [hovered, setHovered] = useState(false);
  return (
    <View {...({ onMouseEnter: () => setHovered(true), onMouseLeave: () => setHovered(false) } as object)}>
    <SongPress menu={{ t }} wide={wide} onPress={() => playRadio(t)} style={({ pressed }) => [s.trackRow, s.tonal, rowShape(first, last), ((wide && hovered) || pressed) && { backgroundColor: C.cardHover }]}>
          <View>
            <Art uri={t.art} seed={t.title} by={t.artist} size={48} radius={14} />
            {(active && playing) || (wide && hovered) ? <View style={s.eqOverlay}>{active && playing ? <Equalizer active /> : <Icon name="play" size={18} color="#fff" />}</View> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[s.title, active && { color: C.green }]}>{t.title}</Text>
            <View style={s.under}><Mark id={t.id} /><View style={{ flex: 1, minWidth: 0 }}>{wide ? <ArtistLink t={t} style={s.sub} /> : <Text numberOfLines={1} style={s.sub}>Song · {t.artist}</Text>}</View></View>
          </View>
          {/* faded, never unmounted: nothing moves under the pointer, and an open menu stays open */}
          {wide && <View style={{ opacity: hovered || fav ? 1 : 0 }}><Heart t={t} /></View>}
          {wide && <Text style={[s.sub, { marginTop: 0, minWidth: 40, textAlign: 'right', fontVariant: ['tabular-nums'] }]}>{t.ms ? fmt(t.ms / 1000) : ''}</Text>}
          <View style={{ opacity: hovered || !wide ? 1 : 0 }}><MoreButton t={t} /></View>
    </SongPress>
    </View>
  );
}

/** Says that a song is kept on this device. */
function Mark({ id }: { id: string }) {
  const kept = useKept(id);
  if (kept === 'no') return null;
  return <View accessibilityLabel={kept === 'yes' ? 'Downloaded' : 'Downloading'} style={{ marginRight: 6 }}>{kept === 'yes' ? <Icon name="arrow-down-circle" size={13} color={C.green} /> : <Loader size={12} color={C.green} />}</View>;
}

/** Top of the Downloads page: adding files, finding songs that may be kept, and how much room they take. */
export function DownloadsHead({ onFind }: { onFind: () => void }) {
  const { notify } = useStore('notify');
  const songs = useSaved().length;
  const [adding, setAdding] = useState(false);
  useEffect(() => { freeSongs().catch(() => {}); }, []); // ready by the time they are wanted
  const add = async () => {
    setAdding(true);
    try { const n = await addFiles(); if (n) notify(n === 1 ? 'Added 1 song' : `Added ${n} songs`); } catch { notify('Couldn’t add that file.'); }
    setAdding(false);
  };
  const button = (label: string, icon: IconName, onPress: () => void, main?: boolean) => (
    <Press accessibilityLabel={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 11, borderRadius: 999, backgroundColor: main ? C.green : C.cardHover }}>
      <Icon name={icon} size={18} color={main ? '#1A0F14' : C.text} />
      <Text style={{ color: main ? '#1A0F14' : C.text, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </Press>
  );
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12, gap: 14 }}>
      <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20 }}>
        {songs ? `${songs} ${songs === 1 ? 'song' : 'songs'} · ${inMB(savedSize())} on this device. ${songs === 1 ? 'It plays' : 'They play'} without internet.` : 'Songs kept here play without internet. Download the ones their artists give away, or add music files you already have.'}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {canPick && button(adding ? 'Adding…' : 'Add music files', 'add', () => { if (!adding) void add(); }, true)}
        {button('Find free downloads', 'search', onFind)}
      </View>
    </View>
  );
}
const inMB = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`);

/* ---------- Pages / drill-down browsing ---------- */
export type Items = { tracks: Track[] } | { groups: Group[] } | { playlists: Playlist[] } | { all: SearchAll } | { artist: ArtistPage };
export type Page = { title: string; /** search results: songs start a radio */ radio?: boolean; load: () => Promise<Items>; label?: string; /** id of one of the listener's own playlists this page shows */ playlistId?: string; /** reload whenever the listener's playlists change */ live?: boolean; /** the same page again with newer contents: what it shows stays until they are here */ keep?: string; header?: React.ReactNode };

export function Browser({ root, empty, header, top = 0 }: { root: Page | null; empty?: React.ReactNode; /** above the first page */ header?: React.ReactNode; /** what floats over its top */ top?: number }) {
  const floor = useFloor();
  // Pages drilled into on top of `root`. Tying them to the root they came from
  // means a new root clears them on its own, with no reset effect.
  const [over, setOver] = useState<{ root: Page | null; pages: Page[] }>({ root, pages: [] });
  const [res, setRes] = useState<{ page: Page | null; items: Items | null; err: string }>({ page: null, items: null, err: '' });
  const { playList } = useStore('playList');
  const wide = useWide();

  const pushed = over.root === root ? over.pages : [];
  const page: Page | null = pushed.length ? pushed[pushed.length - 1] : root;
  const [tries, setTries] = useState(0);
  const lists = usePlaylists(), changed = page?.live ? lists : null;

  useEffect(() => {
    if (!page) return;
    let live = true;
    page.load()
      .then((r) => {
        if (!live) return;
        setRes({ page, items: r, err: '' });
        if ('all' in r) void follow(r.all, (all) => { if (live) setRes({ page, items: { all }, err: '' }); }).catch(() => {});
      })
      .catch((e) => { if (live) setRes({ page, items: null, err: e instanceof UserError ? e.message : 'Check your connection and try again.' }); });
    return () => { live = false; };
  }, [page, tries, changed]);

  // Results belong to the page that asked for them; until they arrive, it's loading.
  const ready = !!page && (res.page === page || (!!page.keep && res.page?.keep === page.keep));
  const items = ready ? res.items : null;
  const err = ready ? res.err : '';
  const loading = !!page && !ready;

  const steps = useRef<(() => void)[]>([]);
  useEffect(() => () => { steps.current.splice(0).forEach((drop) => drop()); }, [root?.title]);
  const push = (title: string, load: () => Promise<Items>, label?: string, extra?: Partial<Page>) => {
    setOver({ root, pages: [...pushed, { title, load, label, ...extra }] });
    steps.current.push(pushBack(() => { steps.current.pop(); setOver((o) => ({ root: o.root, pages: o.pages.slice(0, -1) })); }));
  };
  const goBack = () => { steps.current.pop()?.(); setOver({ root, pages: pushed.slice(0, -1) }); };
  const drilled = pushed.length > 0 || !!page?.label;

  let list: any[] = [];
  let render: (x: any, i: number) => React.ReactElement = () => <View />;
  let hero: React.ReactNode = null;
  const openGroup = (g: Group) => g.kind === 'artist'
    ? openArtist(g.title, g.id)
    : push(g.title, async () => ({ tracks: await albumTracks(g.id) }), 'Album');
  const openArtist = (name: string, id?: string, full?: string) => push(name, async () => {
    const aid = await resolveArtistId(full ?? name, { name, id });
    if (!aid) throw new UserError(`Couldn’t find an artist page for ${name}`);
    return { artist: await artistPage(aid, name) };
  }, 'Artist');
  const openAlbum = (t: Track) => push(t.album, async () => ({
    tracks: t.rgId ? await albumTracks(t.rgId) : await releaseTracks(t.releaseId!),
  }), 'Album');
  const isAll = !!items && ('all' in items || 'artist' in items);
  if (items && 'all' in items) hero = <AllResults r={items.all} open={openGroup} />;
  if (items && 'artist' in items) hero = <ArtistView a={items.artist} open={openGroup} />;

  if (items && 'tracks' in items) {
    const tracks = items.tracks; list = tracks;
    render = (t: Track, i) => (page?.radio ? <SongRow t={t} first={!i} last={i === tracks.length - 1} /> : <TrackRow t={t} i={i} tracks={tracks} wide={wide} />);
    if (drilled && tracks.length && page) {
      hero = (
        <View>
          <LinearGradient colors={[tint(page.title), 'rgba(27,15,38,0)']} style={[s.hero, !wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Art uri={tracks[0].art} seed={page.title} size={wide ? 190 : 150} radius={40} />
            <View style={{ flex: 1, justifyContent: 'flex-end', gap: 6 }}>
              <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>{(page.label || 'ALBUM').toUpperCase()}</Text>
              <Text numberOfLines={2} style={{ color: C.text, fontSize: wide ? 48 : 30, fontWeight: '900', letterSpacing: -1 }}>{page.title}</Text>
              <Text style={{ color: C.dim }}>{tracks.length} {tracks.length === 1 ? 'song' : 'songs'}</Text>
            </View>
          </LinearGradient>
          <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><GreenPlay size={56} onPress={() => playList(tracks, 0)} /></View>
        </View>
      );
    }
  } else if (items && 'groups' in items) {
    list = items.groups;
    const last = list.length - 1;
    render = (g: Group, i) => (
      <Pressable onPress={() => openGroup(g)}
        style={({ hovered, pressed }: any) => [s.trackRow, s.tonal, rowShape(!i, i === last), (hovered || pressed) && { backgroundColor: C.cardHover }]}>
        <Art uri={g.art} seed={g.title} size={56} round={g.kind === 'artist'} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={s.title}>{g.title}</Text>
          <Text numberOfLines={1} style={s.sub}>{g.kind === 'artist' ? `Artist${g.sub !== 'Artist' ? ' · ' + g.sub : ''}` : g.sub}</Text>
        </View>
        <Icon name="chevron-forward" size={20} color={C.faint} />
      </Pressable>
    );
  } else if (items && 'playlists' in items) {
    list = items.playlists;
    const last = list.length - 1;
    render = (p: Playlist, i) => (
      <Pressable onPress={() => push(p.title, async () => ({ tracks: await playlistTracks(p.id) }), 'Playlist', p.id.startsWith('local:') ? { playlistId: p.id.slice(6), live: true } : undefined)}
        style={({ hovered, pressed }: any) => [s.trackRow, s.tonal, rowShape(!i, i === last), (hovered || pressed) && { backgroundColor: C.cardHover }]}>
        <Art seed={p.title} size={56} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={s.title}>{p.title}</Text>
          <Text numberOfLines={1} style={s.sub}>Playlist{p.note ? ' · ' + p.note : ''}</Text>
        </View>
        {p.id.startsWith('local:') && <IconBtn name="trash-outline" size={20} onPress={() => deletePlaylist(p.id.slice(6))} />}
      </Pressable>
    );
  }

  // a row keeps its key when others come and go; a song can be in a list twice
  const seen = new Map<string, number>();
  const keys = list.map((x) => { const n = (seen.get(x.id) ?? 0) + 1; seen.set(x.id, n); return x.id + ':' + n; });

  return (
    <ArtistNav.Provider value={{ artist: openArtist, album: openAlbum }}>
    <PlaylistCtx.Provider value={page?.playlistId ?? null}>
    <RadioCtx.Provider value={!!page?.radio}>
    <View style={{ flex: 1 }}>
      {pushed.length > 0 && (
        <View style={[s.crumb, { paddingTop: top + 8 }]}>
          <Pressable onPress={goBack} style={s.back}>
            <Icon name="chevron-back" size={22} color={C.text} />
          </Pressable>
        </View>
      )}
      {!!err && (
        <View style={{ alignItems: 'center', paddingTop: pushed.length ? 0 : top }}>
          <EmptyState icon="cloud-offline-outline" title="Couldn’t load that" text={err} />
          <Pressable accessibilityRole="button" onPress={() => { setRes({ page: null, items: null, err: '' }); setTries((n) => n + 1); }} style={{ paddingHorizontal: 24, paddingVertical: 12, borderRadius: 999, backgroundColor: C.cardHover }}>
            <Text style={{ color: C.text, fontWeight: '700' }}>Try again</Text>
          </Pressable>
        </View>
      )}
      {!loading && !err && !page && empty}
      <FlatList data={list} keyExtractor={(x, i) => keys[i] ?? x.id + ':' + i} renderItem={({ item, index }) => <Enter i={index} off={index > 9}>{render(item, index)}</Enter>}
        ListHeaderComponent={<>{!pushed.length && !err && <View style={{ height: top }} />}{!pushed.length && header}{page?.header}{hero}</>}
        ListEmptyComponent={loading ? <Skeleton /> : !err && items && !isAll ? <EmptyState icon="albums-outline" title="Nothing here yet" /> : <></>}
        contentContainerStyle={{ paddingBottom: 24 + floor }} showsVerticalScrollIndicator={false} />
    </View>
    </RadioCtx.Provider>
    </PlaylistCtx.Provider>
    </ArtistNav.Provider>
  );
}

/** Loads an artist's photo in the background; '' until it arrives (or when there isn't one). */
export function useArtistPhoto(id?: string, name?: string): string {
  const [found, setFound] = useState({ key: '', uri: '' });
  const key = `${id || ''}|${name || ''}`;
  useEffect(() => {
    let live = true;
    // Artists from the Apple catalogue carry no MusicBrainz id: resolve it by name first.
    const rid = id ? Promise.resolve(id) : name ? findArtistId(name, { prio: 1 }).catch(() => null) : Promise.resolve(null);
    rid.then((i) => (i ? artistPhoto(i) : '')).then((u) => { if (live && u) setFound({ key, uri: u }); }).catch(() => {});
    return () => { live = false; };
  }, [id, name, key]);
  // A photo from a previous artist never shows: it only counts for the key it was found for.
  return found.key === key ? found.uri : '';
}

function ArtistCard({ g, open }: { g: Group; open: (g: Group) => void }) {
  const photo = useArtistPhoto(g.art ? undefined : g.id, g.art ? undefined : g.title); // only looked up when the search gave none
  return <Card round title={g.title} sub="Artist" art={g.art || photo} onPress={() => open(g)} />;
}

/* ---------- Spotify-style "All" search results: Top result, Songs, Artists, Albums ---------- */
function SectionTitle({ children }: { children: string }) {
  return <Text style={{ color: C.text, fontSize: 22, fontFamily: F.displayB, letterSpacing: -0.4, marginTop: 24, marginBottom: 8, paddingHorizontal: 20 }}>{children}</Text>;
}

/** The songs, most viewed first; null while the counts are still coming in, so an unsorted list is never shown.
 * After a few seconds it sorts with what it has, and again when the rest arrive. */
function useByPopularity(songs: Track[]) {
  const [sorted, setSorted] = useState<{ of: Track[]; list: Track[] } | null>(null);
  useEffect(() => {
    let live = true;
    const counts = new Map<Track, number>();
    const sort = () => { if (live) setSorted({ of: songs, list: [...songs].sort((x, y) => (counts.get(y) || 0) - (counts.get(x) || 0)) }); };
    const late = setTimeout(sort, 8000);
    void Promise.all(songs.slice(0, 20).map((t) => songStats(t).then((x) => { counts.set(t, x.count); }, () => {}))).then(() => { clearTimeout(late); sort(); });
    return () => { live = false; clearTimeout(late); };
  }, [songs]);
  return sorted?.of === songs ? sorted.list : null;
}

function ArtistView({ a, open }: { a: ArtistPage; open: (g: Group) => void }) {
  const { playList } = useStore('playList');
  const wide = useWide();
  const songs = useByPopularity(a.songs);
  const photo = useArtistPhoto(a.id);
  const [info, setInfo] = useState<ArtistInfo>({});
  useEffect(() => {
    let live = true;
    setInfo({});
    artistInfo(a.id, a.name).then((x) => live && setInfo(x));
    return () => { live = false; };
  }, [a.id, a.name]);
  return (
    <View>
      <LinearGradient colors={[tint(a.name), 'rgba(27,15,38,0)']} style={[s.hero, !wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <Art uri={photo} seed={a.name} size={wide ? 190 : 130} round />
        <View style={{ flex: 1, justifyContent: 'flex-end', gap: 6 }}>
          <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>ARTIST</Text>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: wide ? 56 : 34, fontWeight: '900', letterSpacing: -1.5 }}>{a.name}</Text>
          {!!info.subscribers && <Text style={{ color: C.text, fontSize: 15, fontWeight: '600', marginTop: 4 }}>{info.subscribers} subscribers</Text>}
        </View>
      </LinearGradient>
      {!!a.songs.length && (
        <>
          <View style={{ paddingHorizontal: 20, paddingBottom: 4 }}><GreenPlay size={56} onPress={() => playList(songs || a.songs, 0)} /></View>
          <SectionTitle>Popular</SectionTitle>
          {songs ? songs.slice(0, 10).map((t, i) => <Enter key={t.id + i} i={i}><TrackRow t={t} i={i} tracks={songs} wide={wide} n={Math.min(10, songs.length)} /></Enter>)
            : a.songs.slice(0, 10).map((t) => <View key={t.id} style={{ paddingHorizontal: 20, paddingVertical: 8 }}><Ghost height={44} /></View>)}
        </>
      )}
      {!!a.albums.length && (
        <Shelf title="Albums">
          {a.albums.map((g) => <Card key={g.id} title={g.title} sub={g.sub} art={g.art} onPress={() => open(g)} />)}
        </Shelf>
      )}
      {!!info.about && (
        <View style={{ marginTop: 8, paddingBottom: 16 }}>
          <SectionTitle>About</SectionTitle>
          {/* full width; on a wide web window the text flows into columns so lines stay readable */}
          <Text style={[{ color: C.dim, fontSize: 15, lineHeight: 23, paddingHorizontal: 20 }, { columnWidth: 420, columnGap: 36 } as object]}>{info.about}</Text>
        </View>
      )}
      {!a.songs.length && !a.albums.length && <EmptyState icon="albums-outline" title="Nothing here yet" />}
    </View>
  );
}

function AllResults({ r, open }: { r: SearchAll; open: (g: Group) => void }) {
  const { playRadio } = useStore('playRadio');
  const wide = useWide();
  const topT = r.top.track, topA = r.top.artist;
  const topPhoto = useArtistPhoto(topA?.art ? undefined : topA?.id, topA?.art ? undefined : topA?.title); // hooks must run before any early return
  if (!topT && !topA && !r.songs.length) return <EmptyState icon="search" title="No results" text="Try a different spelling or fewer words." />;
  const photo = topA ? topA.art || topPhoto : topT?.art;
  const coming = !!r.later && !!topT && r.songs.length < 2; // more songs are on their way, and take their places at once
  const artists = r.artists.filter((g) => g.id !== topA?.id);
  const more = (
    <>
      {!!artists.length && <Shelf title="Artists">{artists.map((g) => <ArtistCard key={g.id} g={g} open={open} />)}</Shelf>}
      {!!r.albums.length && <Shelf title="Albums">{r.albums.map((g) => <Card key={g.id} title={g.title} sub={g.sub.replace(/ • Album$/, '')} art={g.art} onPress={() => open(g)} />)}</Shelf>}
    </>
  );
  const plain = r.songs.filter((t) => !!topA || t.id !== topT?.id).slice(0, 6);
  // Phones: the best match, then the songs.
  if (!wide) return (
    <View style={{ paddingBottom: 8 }}>
      {topA && (
        <Pressable accessibilityRole="button" onPress={() => open(topA)} style={({ pressed }) => [s.trackRow, { paddingVertical: 6 }, pressed && s.pressed]}>
          <Art uri={photo} seed={topA.title} size={48} round />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={s.title}>{topA.title}</Text>
            <Text style={s.sub}>Artist</Text>
          </View>
          <Icon name="chevron-forward" size={20} color={C.faint} />
        </Pressable>
      )}
      {topT && !topA && (
        <Enter>
          <SongPress menu={{ t: topT }} wide={false} onPress={() => playRadio(topT)} style={({ pressed }) => [{ marginHorizontal: 18, marginTop: 6, borderRadius: 32, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: sink(duskPair(topT.title)[0], pressed ? 0.45 : 0.34) }]}>
            <Art uri={photo} seed={topT.title} by={topT.artist} size={104} radius={28} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: '#FFE9E2', fontSize: 13 }}>Top result</Text>
              <Text numberOfLines={2} style={{ color: C.text, fontSize: 23, lineHeight: 26, fontFamily: F.display, letterSpacing: -0.5, marginTop: 4 }}>{topT.title}</Text>
              <Text numberOfLines={1} style={{ color: '#FFE9E2', fontSize: 14, marginTop: 4 }}>{topT.artist}</Text>
            </View>
            <View style={{ alignSelf: 'flex-end' }}><GreenPlay size={52} onPress={() => playRadio(topT)} /></View>
          </SongPress>
        </Enter>
      )}
      {(plain.length > 0 || coming) && <SectionTitle>Songs</SectionTitle>}
      {plain.map((t, i) => <Enter key={t.id + i} i={i}><SongRow t={t} first={!i} last={i === plain.length - 1} /></Enter>)}
      {coming && <Skeleton rows={5} />}
      {more}
    </View>
  );
  const songs = r.songs.filter((t) => t.id !== topT?.id).slice(0, 4);
  return (
    <View style={{ paddingBottom: 8 }}>
      <View style={{ flexDirection: 'row' }}>
        {(topT || topA) && (
          <Enter style={{ flex: 2, minWidth: 0 }}>
            <SectionTitle>Top result</SectionTitle>
            <Pressable onPress={() => (topA ? open(topA) : topT && playRadio(topT))}
              style={({ hovered }: any) => ({ marginHorizontal: 20, padding: 20, height: 272, borderRadius: 36, backgroundColor: sink(duskPair(topA?.title || topT?.title || '')[0], hovered ? 0.42 : 0.32), justifyContent: 'space-between' })}>
                <>
                  <Art uri={photo} seed={topA?.title || topT?.title || ''} size={116} round={!!topA} radius={32} />
                  <View style={{ paddingRight: 64 }}>
                    <Text numberOfLines={2} style={{ color: C.text, fontSize: 30, lineHeight: 34, fontFamily: F.display, letterSpacing: -0.7 }}>{topA?.title || topT?.title}</Text>
                    <Text numberOfLines={1} style={[s.sub, { fontSize: 14, marginTop: 4, color: '#FFE9E2' }]}>{topA ? 'Artist' : `Song · ${topT?.artist}`}</Text>
                  </View>
                  {!!topT && <View pointerEvents="box-none" style={{ position: 'absolute', right: 18, bottom: 18 }}><GreenPlay size={56} onPress={() => playRadio(topT)} /></View>}
                </>
            </Pressable>
          </Enter>
        )}
        {(!!songs.length || coming) && (
          <View style={{ flex: 3, minWidth: 0 }}>
            <SectionTitle>Songs</SectionTitle>
            {coming ? <Skeleton rows={4} /> : songs.map((t, i) => <Enter key={t.id + i} i={i + 1}><SongRow t={t} first={!i} last={i === songs.length - 1} /></Enter>)}
          </View>
        )}
      </View>
      {more}
    </View>
  );
}

/* ---------- Sliders ---------- */
const BARS = Array.from({ length: 88 }, (_, i) => 8 + Math.abs(Math.sin(i * 1.7) * 20 + Math.sin(i * 0.55) * 12));
const WaveBar = memo(function WaveBar({ height, radius, color }: { height: number; radius: number; color: string }) { return <View style={{ flex: 1, height, borderRadius: radius, backgroundColor: color }} />; });
/** The song as a wave, played up to `pct`: the seek bar of every player. Only the bars that change colour are drawn again. */
export function Wave({ pct, aim = null, small, unit = 1, bars = 44 }: { bars?: 28 | 44 | 88; pct: number; /** where the pointer is */ aim?: number | null; /** a lower one, for the mini player */ small?: boolean; /** TVs: how much larger than on a phone */ unit?: number }) {
  const k = ((small ? 24 : 44) / 44) * unit;
  return (
    <View style={{ height: 44 * k, flexDirection: 'row', alignItems: 'center', gap: (small ? 2 : 3) * unit }}>
      {BARS.slice(0, bars).map((h, i) => <WaveBar key={i} height={h * k} radius={3 * unit} color={i / bars < pct ? C.wave : aim !== null && i / bars < aim ? '#B79CFF' : C.rest} />)}
      <View pointerEvents="none" style={{ position: 'absolute', left: `${pct * 100}%`, marginLeft: (small ? -1.5 : -2) * unit, top: 2 * k, width: (small ? 3 : 4) * unit, height: 40 * k, borderRadius: 2 * unit, backgroundColor: C.text }} />
    </View>
  );
}
export function Slider({ value, onChange, height = 4, knob = true, wave = false, small = false, label }: { /** a lower wave, for the mini player */ small?: boolean; value: number; onChange: (v: number) => void; height?: number; knob?: boolean; wave?: boolean;
  /** Seek bar: text for a position, shown above the pointer. When set, the value is applied on release, not on every move. */
  label?: (v: number) => string }) {
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const live = (v: number) => { setDrag(v); if (!label) onChange(v); };
  
  const aim = drag ?? hover; // where the pointer is
  const box = useRef<any>(null);
  const left = useRef(0);
  const pct = Math.max(0, Math.min(1, drag ?? value));
  // locationX is relative to whichever child was hit, so use page coordinates against the track's measured left edge.
  const at = (e: any) => Math.max(0, Math.min(1, (e.nativeEvent.pageX - left.current) / w));
  const release = () => { if (label && held.current.v !== null) onChange(held.current.v); held.current = { down: false, v: null }; setDrag(null); };
  const held = useRef<{ down: boolean; v: number | null }>({ down: false, v: null });
  const move = (v: number) => { held.current.v = v; live(v); };
  const start = (e: any) => {
    const pageX = e.nativeEvent.pageX;
    held.current = { down: true, v: null };
    box.current?.measureInWindow((x: number) => {
      left.current = x;
      const v = Math.max(0, Math.min(1, (pageX - x) / w));
      if (held.current.down) move(v); else onChange(v); // a quick click is already over
    });
  };
  const tall = small ? 24 : 44; // of the wave
  const under = (e: any) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.nativeEvent.clientX - r.left) / r.width)); };
  return (
    <View ref={box} onLayout={(e) => setW(e.nativeEvent.layout.width || 1)} style={[{ height: wave ? tall : 20, justifyContent: 'center', flex: 1 }, { cursor: 'pointer' } as object]}
      // the browser has real pointer events; the touch responder is only for phones
      {...(Platform.OS === 'web' ? ({
        onPointerDown: (e: any) => { e.currentTarget.setPointerCapture?.(e.pointerId); held.current = { down: true, v: null }; move(under(e)); },
        onPointerMove: (e: any) => { const v = under(e); setHover(v); if (held.current.down) move(v); },
        onPointerUp: release,
        onPointerCancel: () => { held.current = { down: false, v: null }; setDrag(null); },
        onPointerLeave: () => setHover(null),
      } as object) : {
        onStartShouldSetResponder: () => true, onMoveShouldSetResponder: () => true, onResponderTerminationRequest: () => false,
        onResponderGrant: start, onResponderMove: (e: any) => move(at(e)), onResponderRelease: release, onResponderTerminate: () => setDrag(null),
      })}>
      {label && aim !== null && (
        <View pointerEvents="none" style={{ position: 'absolute', left: `${Math.max(5, Math.min(95, aim * 100))}%`, marginLeft: -22, top: -20, width: 44, paddingVertical: 2, borderRadius: 8, backgroundColor: C.text, alignItems: 'center', zIndex: 2 }}>
          <Text style={{ color: C.bg, fontSize: 11, fontWeight: '800' }}>{label(aim)}</Text>
        </View>
      )}
      {wave ? (
        <Wave pct={pct} aim={aim} small={small} bars={w > 1 && w < 260 ? 28 : 44} />
      ) : (() => { const hovered = drag !== null; return (
        <View>
          <View style={{ height, borderRadius: height, backgroundColor: C.rest, overflow: 'hidden' }}>
            <View style={{ height, width: `${pct * 100}%`, backgroundColor: hovered ? C.green : C.text }} />
          </View>
          {knob && hovered && <View style={{ position: 'absolute', left: Math.max(0, pct * w - 6), top: (height - 12) / 2, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' }} />}
        </View>
      ); })()}
    </View>
  );
}

/** True once something has gone on for a while; a short wait is not worth showing. */
export function useLong(on: boolean, ms = 900): boolean {
  const [long, setLong] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setLong(true), ms);
    return () => { clearTimeout(timer); setLong(false); };
  }, [on, ms]);
  return on && long;
}
/** The one play/pause button, in every player. */
export function PlayButton({ size }: { size: number }) {
  const { playing, togglePlay, busy } = useStore('playing', 'togglePlay', 'busy');
  const slow = useLong(busy);
  // tall it is a rounded square, on the players it is wider than tall
  const wide = size > 50, width = wide ? Math.round(size * 1.35) : size, icon = Math.round(size * (wide ? 0.5 : 0.55)), radius = Math.round(size * (wide ? 0.38 : 0.34));
  const [ring, setRing] = useState(0);
  return (
    <View>
      {ring > 0 && <Ring key={ring} size={size} width={width} radius={radius} color={C.green} done={() => setRing(0)} />}
      <Press depth={0.88} accessibilityLabel={playing ? 'Pause' : 'Play'} onPress={() => { if (!playing) setRing((n) => n + 1); tapFeedback(); togglePlay(); }} style={({ hovered }) => [{
        width, height: size, borderRadius: radius, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center',
      }, hovered && { transform: [{ scale: 1.06 }] }]}>
        {slow ? <Loader size={Math.round(size * 0.42)} color="#1A0F14" /> : <Pop k={playing}><Icon name={playing ? 'pause' : 'play'} size={icon} color="#1A0F14" style={playing ? undefined : { marginLeft: size > 50 ? 4 : 2 }} /></Pop>}
      </Press>
    </View>
  );
}

/** The seek bar with the time played and the length, beside it or `under` it. The only part of a player that moves all the time. */
export function SeekRow({ small, under }: { small?: boolean; under?: boolean }) {
  const { duration, seek } = useStore('duration', 'seek');
  const position = usePosition();
  const bar = <Slider wave small={small} label={(v) => fmt(v * duration)} value={duration > 0 ? position / duration : 0} onChange={(v) => { if (duration > 0) seek(v * duration); }} />;
  if (!under) return <View style={{ flexDirection: 'row', alignItems: 'center', gap: small ? 6 : 8, width: '100%' }}><Text style={s.time}>{fmt(position)}</Text>{bar}<Text style={s.time}>{fmt(duration)}</Text></View>;
  return (
    <>
      {/* a row, so the slider's flex: 1 is a width: in a column it would collapse its height */}
      <View style={{ flexDirection: 'row' }}>{bar}</View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2, marginBottom: 6 }}>
        <Text style={[s.time, { textAlign: 'left' }]}>{fmt(position)}</Text>
        <Text style={[s.time, { textAlign: 'right' }]}>{fmt(duration)}</Text>
      </View>
    </>
  );
}

/** Seek bar, times and buttons: the same block at the foot of the full player, the queue and the lyrics. */
export function PlayerControls() {
  return (
    <View style={{ width: '100%', maxWidth: 472, alignSelf: 'center' }}>
      <SeekRow under />
      <Transport big spread />
    </View>
  );
}

export function Transport({ big, spread, low }: { big?: boolean; /** above the wave, where there is no room beside it */ low?: boolean; /** across the whole width */ spread?: boolean }) {
  const { next, prev, shuffle, repeat, toggleShuffle, cycleRepeat } = useStore('next', 'prev', 'shuffle', 'repeat', 'toggleShuffle', 'cycleRepeat');
  const sz = big ? 32 : 26;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', ...(spread ? { justifyContent: 'space-between' as const, marginHorizontal: -8 } : { gap: big ? 24 : 10 }) }}>
      <IconBtn name="shuffle" label="Shuffle" size={big ? 24 : 21} color={shuffle ? C.amber : C.text} onPress={toggleShuffle} />
      <IconBtn name="play-skip-back" label="Previous" size={sz} color={C.text} onPress={() => { tapFeedback(); prev(); }} />
      <PlayButton size={big ? 68 : low ? 44 : 56} />
      <IconBtn name="play-skip-forward" label="Next" size={sz} color={C.text} onPress={() => { tapFeedback(); next(); }} />
      <View>
        <IconBtn name="repeat" label="Repeat" size={big ? 24 : 21} color={repeat === 'off' ? C.text : C.amber} onPress={cycleRepeat} />
        {repeat === 'one' && <Text style={{ position: 'absolute', right: -2, top: -2, color: C.amber, fontSize: 10, fontWeight: '900' }}>1</Text>}
      </View>
    </View>
  );
}

/* ---------- Lyrics ---------- */
const lyricOffsets = new Map<string, number>(); // manual sync nudge per song (seconds), remembered on this device
const OFFSETS_KEY = 'mujik.lyricOffsets';
const offsetsLoaded = AsyncStorage.getItem(OFFSETS_KEY).then((v) => { for (const [k, n] of Object.entries(JSON.parse(v || '{}'))) lyricOffsets.set(k, n as number); }).catch(() => {});
/** The letters lyrics are shown in, for every song that has them; null = as written. Remembered on this device. */
const LETTERS_KEY = 'mujik.lyricLetters';
let letters: Script | null = null;
const lettersSubs = new Set<() => void>();
export const setLetters = (x: Script | null, save = true) => {
  letters = x;
  if (save) (x ? AsyncStorage.setItem(LETTERS_KEY, x) : AsyncStorage.removeItem(LETTERS_KEY)).catch(() => {});
  lettersSubs.forEach((f) => f());
};
AsyncStorage.getItem(LETTERS_KEY).then((v) => { if (v === 'latin' || v === 'deva') setLetters(v, false); }).catch(() => {});
export const useLetters = (): Script | null => useSyncExternalStore((f) => { lettersSubs.add(f); return () => { lettersSubs.delete(f); }; }, () => letters, () => null);
const NONE: Lyrics['synced'] = [], NO_WEIGHTS: Weights = [];
/** The current song's lyrics and which line is being sung. */
export function useLyrics() {
  const { current, duration } = useStore('current', 'duration');
  const id = current?.id, secs = Math.round(duration);
  const [got, setGot] = useState(0); // answers so far
  const [failed, setFailed] = useState(''); // the song whose lyrics could not be reached so far
  // the version is picked again once the real length of the audio is known, or the video plays. undefined = still loading
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const own = useMemo(() => (current ? lyricsNow(current, duration) : undefined), [id, secs, got]);
  const wanted = useLetters();
  const data = useMemo(() => (own && wanted ? lyricsIn(own, wanted) : own), [own, wanted]);
  const scripts = useMemo(() => (own ? lyricScripts(own) : []), [own]);
  const script = wanted && scripts.includes(wanted) ? wanted : scripts[0];
  // the video is another cut of the song, so a sync nudge made for one does not fit the other
  const video = useVideoOpen();
  const nudgeKey = (id || '') + (video ? '|video' : '');
  useEffect(() => {
    if (!current || lyricsNow(current) !== undefined) return;
    let live = true, cancel = () => {};
    // a request that fails says nothing about the song: it is made again, a little later each time
    const load = (wait: number) => {
      getLyrics(current, duration).then(() => { if (live) setGot((n) => n + 1); }).catch(() => {
        if (!live) return;
        setFailed(current.id);
        cancel = after(wait, () => load(Math.min(60_000, wait * 2)));
      });
    };
    load(3000);
    return () => { live = false; cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const [, bump] = useState(0);
  const refresh = () => bump((n) => n + 1);
  useEffect(() => { void offsetsLoaded.then(refresh); }, []);
  const lines = data?.synced ?? NONE;
  // the same lines as somebody wrote them, before the letters were changed here
  const written = (own && wanted && scripts.includes(wanted) ? own.typed[wanted] : undefined) ?? own?.synced ?? NONE;
  const offset = lyricOffsets.get(nudgeKey) || 0;
  const active = useAt((at) => { let n = -1; while (n + 1 < lines.length && lines[n + 1].t <= at + offset + 0.2) n++; return n; });
  return { data, failed: failed === id && data === undefined, lines, offset, nudgeKey, active, refresh, scripts, script, written };
}
/**
 * Browser: the page is at its new place at once, and every line glides there from where it was, all together. The browser
 * moves them by itself, so it stays smooth however busy the app is, and a line that is still on its way goes on from there.
 */
function glide(view: unknown, to: number): boolean {
  const el = (view as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.(), rows = [...(el?.firstElementChild?.children ?? [])] as HTMLElement[];
  if (!el || !rows.length || !rows[0].animate) return false;
  const { top, bottom } = el.getBoundingClientRect(), before = rows.map((r) => r.getBoundingClientRect());
  rows.forEach((r) => r.getAnimations().forEach((a) => { if (a.id === 'glide') a.cancel(); }));
  el.scrollTop = to;
  const after = rows.map((r) => r.getBoundingClientRect().top);
  rows.forEach((r, i) => {
    const by = before[i].top - after[i], tall = before[i].height;
    if (Math.abs(by) < 1 || (Math.min(before[i].top, after[i]) > bottom || Math.max(before[i].top, after[i]) + tall < top)) return;
    r.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { id: 'glide', duration: 620, easing: 'cubic-bezier(0.33,0,0.1,1)' });
  });
  return true;
}
/** Keeps the line being sung in the middle of the page with one slow, even movement. Scrolling by hand is left alone for a few
 * seconds; then the page goes back to that line by itself, also when no new line starts. */
function useFollow(trackId: string | undefined, active: number) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [tall, setTall] = useState(useWindowDimensions().height * 0.7);
  const room = useRef(tall), at = useRef(0), byHand = useRef(false), frame = useRef(0), back = useRef<ReturnType<typeof setTimeout>>(undefined);
  const rows = useRef<{ y: number; h: number }[]>([]), line = useRef(active);
  const centre = useCallback((now?: boolean) => {
    if (byHand.current && !now) return;
    // a browser does not tell when a line has only moved, so there the page itself is asked
    const el = Platform.OS === 'web' ? ((scroll.current as { getScrollableNode?: () => HTMLElement } | null)?.getScrollableNode?.()?.firstElementChild?.children[line.current] as HTMLElement | undefined) : undefined;
    const row = el ? { y: el.offsetTop, h: el.offsetHeight } : rows.current[line.current];
    if (line.current < 0 || !row) return;
    const to = Math.max(0, row.y + row.h / 2 - room.current / 2), from = at.current;
    cancelAnimationFrame(frame.current);
    if (!now && Platform.OS === 'web' && !calm() && glide(scroll.current, to)) return;
    if (now || calm()) { at.current = to; scroll.current?.scrollTo({ y: to, animated: false }); return; }
    const start = Date.now(), ms = Math.min(1100, 640 + Math.abs(to - from) * 0.5);
    const step = () => {
      const p = Math.min(1, (Date.now() - start) / ms), e = 1 - Math.pow(1 - p, 4);
      scroll.current?.scrollTo({ y: from + (to - from) * e, animated: false });
      if (p < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  }, []);
  useEffect(() => () => { cancelAnimationFrame(frame.current); clearTimeout(back.current); }, []);
  useEffect(() => {
    cancelAnimationFrame(frame.current); clearTimeout(back.current);
    byHand.current = false; at.current = 0; rows.current = [];
  }, [trackId]);
  useEffect(() => { line.current = active; centre(); }, [active, centre]);
  const hands = useMemo(() => {
    const touched = () => {
      byHand.current = true; cancelAnimationFrame(frame.current); clearTimeout(back.current);
      back.current = setTimeout(() => { byHand.current = false; centre(); }, 3500);
    };
    return {
      onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => { at.current = e.nativeEvent.contentOffset.y; },
      onLayout: (e: { nativeEvent: { layout: { height: number } } }) => { room.current = e.nativeEvent.layout.height; setTall(room.current); centre(true); },
      onScrollBeginDrag: touched, onScrollEndDrag: touched, onTouchMove: touched, onWheel: touched,
    } as object;
  }, [centre]);
  /** A line has been placed; the one being sung brings the page along the first time. */
  const put = useCallback((i: number, y: number, h: number) => { rows.current[i] = { y, h }; }, []);
  /** Someone asked for another place in the song: the page goes there at once. */
  const release = useCallback(() => { byHand.current = false; clearTimeout(back.current); }, []);
  return { scroll, centre, hands, put, release, tall };
}
type RowDo = { seek: (i: number) => void; hold?: (i: number) => void; put: (i: number, y: number, h: number) => void };
/** One line of the page. Its box never changes size, so nothing jumps when the next line starts; and only the lines whose looks change are drawn again. */
const LyricRow = memo(function LyricRow({ i, text, meaning, weights, on, start, span, pace, words, ends, act }: { i: number; text: string; meaning?: string; weights: Weights; on: boolean; start: number; span: number; pace: number; words?: number[]; ends?: number; act: RowDo }) {
  return (
    <Pressable accessibilityLabel={(text || 'Music') + (meaning ? `. ${meaning}` : '')} onPress={() => act.seek(i)} delayLongPress={380} onLongPress={act.hold && (() => act.hold!(i))} onLayout={(e) => act.put(i, e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
      style={({ hovered }: any) => [{ flexDirection: 'row', paddingVertical: 11, paddingHorizontal: 14, borderRadius: 22 }, hovered && !on && { backgroundColor: 'rgba(247,241,255,0.04)' }]}>
      <SungLine text={text} meaning={meaning} weights={weights} on={on} start={start} span={span} pace={pace} words={words} ends={ends} size={28} line={37} />
    </Pressable>
  );
});
/** How the lyrics are shown: how they move, their letters, and the language they are translated into. */
function LyricsOptions({ scripts, script, to, onClose }: { scripts: Script[]; script: Script; to: string; onClose: () => void }) {
  const look = useLook();
  const head = (text: string) => <Text accessibilityRole="header" style={{ color: C.dim, fontSize: 13, fontWeight: '700', marginTop: 18, marginBottom: 8 }}>{text}</Text>;
  const chip = (key: string, label: string, on: boolean, pick: () => void) => (
    <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={pick}
      style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.amber : C.cardHover, opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ color: on ? C.bg : C.text, fontSize: 15, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Enter y={24} scale={0.96} ms={300} style={{ width: '100%', maxWidth: 440, maxHeight: '100%' }}>
          <Pressable onPress={() => {}} style={{ flexShrink: 1, backgroundColor: C.panel, borderRadius: 24, paddingBottom: 22 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 24, paddingRight: 12, paddingTop: 14 }}>
              <Text accessibilityRole="header" style={{ color: C.text, fontSize: 22, fontFamily: F.display }}>Lyrics options</Text>
              <IconBtn name="close" label="Close" size={22} color={C.text} onPress={onClose} />
            </View>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 24 }}>
              {head('Animation')}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{LOOK_KEYS.map((k) => chip(k, LOOKS[k].name, k === look, () => setLook(k)))}</View>
              {scripts.length > 1 && <>{head('Letters')}<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{scripts.map((x) => chip(x, SCRIPT_NAMES[x], x === script, () => setLetters(x === scripts[0] ? null : x)))}</View></>}
              {head('Translation')}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {chip('off', 'Off', !to, () => { setTongue(''); onClose(); })}
                {Object.entries(TONGUES).map(([k, name]) => chip(k, name, k === to, () => { setTongue(k); onClose(); }))}
              </View>
              <Text style={{ color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 16 }}>Translated by AI, so a line may be off. Your choice stays for every song.</Text>
            </ScrollView>
          </Pressable>
        </Enter>
      </Pressable>
    </Modal>
  );
}
const ON_AMBER = '#2A1A00';
/** Browser: lines fade away at the top and bottom of the page, so there is no edge under the header. Elsewhere a shade at the bottom does it. */
const FADE = Platform.OS === 'web' ? ({ maskImage: 'linear-gradient(transparent, #000 44px, #000 calc(100% - 72px), transparent)' } as object) : undefined;
/** The lyrics themselves. Desktop shows this in place of the page content (the real player bar stays below); mobile wraps it in a modal. */
export function LyricsView({ onClose, withControls, fullscreen, onToggleFull }: { onClose: () => void; withControls?: boolean; fullscreen?: boolean; onToggleFull?: () => void }) {
  const { current, seek } = useStore('current', 'seek');
  const { data, failed, lines, offset, nudgeKey, active, refresh, scripts, script, written } = useLyrics();
  const { to, weights, meaning, state, same, again } = useMeaning(written);
  const pace = useMemo(() => paceOf(lines), [lines]);
  const { scroll, centre, hands, put, release, tall } = useFollow(current?.id, active);
  const [asking, setAsking] = useState(false); // which language
  const [oneRow, setOneRow] = useState(!withControls); // room for the song and the buttons beside each other
  const [share, setShare] = useState<number | null>(null); // the line a picture is made from
  const opened = useRef(false);
  // on desktop the lyrics take the place of the video; on the phone they open over it and it plays on
  useEffect(() => { if (!withControls) setVideoOpen(false); }, [withControls]);
  // other lyrics or letters, or a translation that makes the lines taller: the page goes straight to the line being sung again
  useEffect(() => {
    opened.current = false;
    const f = requestAnimationFrame(() => centre(true));
    return () => cancelAnimationFrame(f);
  }, [data, meaning, centre]);
  const nudge = (d: number) => {
    lyricOffsets.set(nudgeKey, Math.round(((lyricOffsets.get(nudgeKey) || 0) + d) * 10) / 10);
    AsyncStorage.setItem(OFFSETS_KEY, JSON.stringify(Object.fromEntries(lyricOffsets))).catch(() => {});
    refresh();
  };
  // what the lines do, without drawing them all again when something else changes
  const doing = useRef({ active, lines, offset, seek });
  useEffect(() => { doing.current = { active, lines, offset, seek }; });
  const act = useMemo((): RowDo => ({
    seek: (i) => { const { lines, offset, seek } = doing.current; release(); seek(Math.max(0, lines[i].t - offset)); },
    hold: canDraw && withControls ? setShare : undefined,
    put: (i, y, h) => {
      put(i, y, h);
      if (i === doing.current.active && !opened.current) { opened.current = true; centre(true); } // open at the line being sung
    },
  }), [centre, put, release, withControls]);
  if (!current) return null;
  const [c1, c2] = duskPair(current.title);
  const tools = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {(scripts.length > 1 || lines.length > 0) && (
        <Pressable accessibilityRole="button" accessibilityLabel="Lyrics options" hitSlop={6} onPress={() => setAsking(true)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(247,241,255,0.08)', opacity: pressed ? 0.6 : 1 })}>
          <Icon name="options-outline" size={16} color={to ? C.amber : C.text} />
          <Text style={{ color: to ? C.amber : C.text, fontSize: 13, fontWeight: '700' }}>{to ? TONGUES[to] : scripts.length > 1 ? SCRIPT_NAMES[script] : 'Options'}</Text>
        </Pressable>
      )}
      {lines.length > 0 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: 999, backgroundColor: 'rgba(247,241,255,0.08)' }}>
          <IconBtn name="remove" size={18} color={C.text} onPress={() => nudge(-0.2)} />
          <Text style={{ color: C.dim, fontSize: 12, fontWeight: '700', minWidth: 36, textAlign: 'center' }}>{offset ? `${offset}s` : 'Sync'}</Text>
          <IconBtn name="add" size={18} color={C.text} onPress={() => nudge(0.2)} />
        </View>
      )}
      {!!data && <IconBtn name="share-outline" label="Share the lyrics" size={20} color={C.text} onPress={() => { if (canDraw) setShare(active); else void handLink(current.title, current.artist, songLink(current)).catch(() => {}); }} />}
      {onToggleFull && <IconBtn name={fullscreen ? 'contract-outline' : 'expand-outline'} size={22} color={C.text} onPress={onToggleFull} />}
    </View>
  );
  return (
    <View onLayout={(e) => setOneRow(e.nativeEvent.layout.width >= 640)} style={{ flex: 1, backgroundColor: C.bg, overflow: 'hidden', borderRadius: withControls ? 0 : 38 }}>
      <Drift colors={[c1, c2]} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, ...(oneRow ? { paddingLeft: 22, paddingRight: 16, paddingTop: 16, paddingBottom: 10 } : { paddingHorizontal: 16, paddingVertical: 10 }) }}>
        <Art uri={current.art} seed={current.title} by={current.artist} size={oneRow ? 48 : 42} radius={14} />
        <View accessible accessibilityLabel={`${current.title}, ${current.artist}`} style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: C.text, fontSize: 16, fontWeight: '800' }}>{current.title}</Text>
          <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13, marginTop: 2 }}>{current.artist}</Text>
        </View>
        {oneRow && tools}
        <IconBtn name="close" label="Close" size={24} color={C.text} onPress={onClose} />
      </View>
      {!oneRow && <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 8, paddingBottom: 6 }}>{tools}</View>}
      <View style={{ flex: 1, minHeight: 0 }}>
        {!!data && lines.length > 0 && !!to && same && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 18, zIndex: 2, alignItems: 'center' }}>
            <Text accessibilityLiveRegion="polite" style={{ color: C.text, fontSize: 13, fontWeight: '600', backgroundColor: 'rgba(44,27,57,0.94)', borderRadius: 999, overflow: 'hidden', paddingHorizontal: 16, paddingVertical: 9 }}>{`Already in ${TONGUES[to]}`}</Text>
          </View>
        )}
        {!!data && lines.length > 0 && !!to && (state === 'loading' || state === 'failed') && (
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, right: 12, top: 10, zIndex: 2, alignItems: 'center' }}>
            <Enter key={state} y={-14} ms={260}>
              <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingLeft: 18, paddingRight: state === 'failed' ? 8 : 20, borderRadius: 26, backgroundColor: C.amber, boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }}>
                {state === 'loading' && <Loader size={22} color={ON_AMBER} />}
                <Text style={{ color: ON_AMBER, fontSize: 15, fontWeight: '800', flexShrink: 1 }}>{state === 'loading' ? `Translating to ${TONGUES[to]}…` : 'Couldn’t translate this song'}</Text>
                {state === 'failed' && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Try the translation again" onPress={again} style={({ pressed }) => ({ height: 38, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 19, backgroundColor: ON_AMBER, opacity: pressed ? 0.7 : 1 })}>
                    <Text style={{ color: C.amber, fontSize: 14, fontWeight: '800' }}>Try again</Text>
                  </Pressable>
                )}
              </View>
            </Enter>
          </View>
        )}
        {failed ? <EmptyState icon="reader-outline" title="Couldn’t load the lyrics" text="Check your connection. Trying again…" /> : data === undefined ? <LinesGhost />
          : !data ? <EmptyState icon="reader-outline" title="No lyrics found" text="We couldn’t find lyrics for this song." />
          : (
            <ScrollView key={current.id} ref={scroll} {...hands} style={FADE} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 18, paddingBottom: Math.max(120, Math.round(tall / 2)), maxWidth: 780, width: '100%', alignSelf: 'center' }} showsVerticalScrollIndicator={false}>
              {lines.length > 0 ? lines.map((l, i) => {
                return <LyricRow key={i} i={i} text={l.text} meaning={meaning?.[i]} weights={weights[i] ?? NO_WEIGHTS} on={i === active} start={l.t - offset} span={(lines[i + 1]?.t ?? l.t + 6) - l.t} pace={pace} words={l.words} ends={l.ends} act={act} />;
              }).concat(data.source ? [<Text key="source" style={{ color: C.dim, fontSize: 12, marginTop: 20, marginHorizontal: 14 }}>{`Lyrics from ${data.source}`}</Text>] : []) : (
                <>
                  <Text style={{ color: C.amber, fontSize: 12, fontWeight: '800', letterSpacing: 1.2, marginBottom: 14, marginHorizontal: 14 }}>NOT TIME-SYNCED FOR THIS VERSION</Text>
                  <Text style={{ color: 'rgba(247,241,255,0.85)', fontSize: 22, fontFamily: F.displayB, lineHeight: 36, marginHorizontal: 14 }}>{data.plain}</Text>
                </>
              )}
            </ScrollView>
          )}
        {!FADE && <LinearGradient pointerEvents="none" colors={['rgba(27,15,38,0)', 'rgba(27,15,38,0.7)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 70 }} />}
      </View>
      {withControls && (
        <View style={{ paddingHorizontal: 24, paddingBottom: 16 }}><PlayerControls /></View>
      )}
      {asking && <LyricsOptions scripts={scripts} script={script} to={to} onClose={() => setAsking(false)} />}
      {share !== null && <ShareSheet t={current} line={share} onClose={() => setShare(null)} />}
    </View>
  );
}

export function LyricsModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const i = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      {visible && <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: i.top, paddingBottom: i.bottom }}><LyricsView onClose={onClose} withControls /></View>}
    </Modal>
  );
}
/* ---------- Side queue (desktop) ---------- */
export function QueueRow({ t, onPress, active, playing, right, onRemove }: { t: Track; onPress: () => void; active: boolean; playing: boolean; right?: React.ReactNode; onRemove?: () => void }) {
  const { hold, sheet } = useSongMenu({ t, onRemove });
  return (
    <>
    <Pressable onPressIn={warm(t)} onPress={onPress} {...hold(!!right)} style={({ hovered, pressed }: any) => [s.trackRow, { paddingHorizontal: 8 }, hovered && { backgroundColor: 'rgba(255,255,255,0.1)' }, pressed && s.pressed]}>
      {({ hovered }: any) => (
        <>
          <View>
            <Art uri={t.art} seed={t.title} by={t.artist} size={44} />
            {active && playing && <View style={s.eqOverlay}><Equalizer active /></View>}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[s.title, active && { color: C.green }]}>{t.title}</Text>
            <Text numberOfLines={1} style={s.sub}>{t.artist}</Text>
          </View>
          {right ?? <View style={{ opacity: hovered ? 1 : 0 }}><MoreButton t={t} onRemove={onRemove} /></View>}
        </>
      )}
    </Pressable>
    {sheet}
    </>
  );
}
/** Search box at the top of the queue: find any song and add it after the ones already queued (before the automatic suggestions). */
export function QueueSearch({ onSearching }: { onSearching: (b: boolean) => void }) {
  const { enqueue, queue } = useStore('enqueue', 'queue');
  const [text, setText] = useState('');
  const [res, setRes] = useState<Track[] | null>(null);
  const [err, setErr] = useState('');
  const [added, setAdded] = useState<Set<string>>(new Set());
  const seq = useRef(0);
  useEffect(() => {
    const q = text.trim();
    if (!q) { setRes(null); setErr(''); return; }
    const n = ++seq.current;
    const timer = setTimeout(() => {
      tasteSongs(q, 12).then((r) => { if (n === seq.current) { setRes(r); setErr(''); } })
        .catch(() => { if (n === seq.current) { setRes([]); setErr('Couldn’t search right now.'); } });
    }, 350);
    return () => clearTimeout(timer);
  }, [text]);
  useEffect(() => { onSearching(res !== null); return () => onSearching(false); }, [res]);
  const inQueue = (t: Track) => added.has(t.id) || queue.some((x) => x.id === t.id);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, height: 38, borderRadius: 19, backgroundColor: C.cardHover }}>
        <Icon name="search" size={16} color={C.dim} />
        <TextInput value={text} onChangeText={setText} placeholder="Search songs to add" placeholderTextColor={C.faint} autoCapitalize="none"
          style={{ flex: 1, color: C.text, fontSize: 14, outlineStyle: 'none' } as object} />
        {!!text && <IconBtn name="close" size={16} onPress={() => setText('')} style={{ width: 24, height: 24 }} />}
      </View>
      {res !== null && (
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16 }}>
          {res.length === 0 && <Text style={[s.sub, { padding: 12 }]}>{err || 'No songs found.'}</Text>}
          {res.map((t) => (
            <QueueRow key={t.id} t={t} active={false} playing={false}
              onPress={() => { if (!inQueue(t)) { enqueue(t); setAdded((a) => new Set(a).add(t.id)); } }}
              right={<Icon name={inQueue(t) ? 'checkmark' : 'add'} size={22} color={inQueue(t) ? C.green : C.dim} />} />
          ))}
        </ScrollView>
      )}
    </>
  );
}

/** Wraps a queue row so it can be dragged to a new place (web). `qi` is the row's index in the queue. */
function DragRow({ qi, drag, over, setDrag, setOver, children }: { qi: number; drag: number | null; over: number | null; setDrag: (n: number | null) => void; setOver: (n: number | null) => void; children: React.ReactNode }) {
  const { moveQueue } = useStore('moveQueue');
  if (Platform.OS !== 'web') return <>{children}</>;
  const end = () => { setDrag(null); setOver(null); };
  return React.createElement('div', {
    draggable: true,
    onDragStart: (e: any) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(qi)); setDrag(qi); },
    onDragOver: (e: any) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== qi) setOver(qi); },
    onDrop: (e: any) => { e.preventDefault(); if (drag !== null) moveQueue(drag, qi); end(); },
    onDragEnd: end,
    style: { cursor: 'grab', opacity: drag === qi ? 0.35 : 1, boxShadow: drag !== null && over === qi && drag !== qi ? 'inset 0 2px 0 #1ed760' : 'none' },
  }, children);
}
/** Asks for other suggestions. `waiting` until they are in the queue, also when it is another device's. */
export function useRefresh(): [refresh: () => void, waiting: boolean] {
  const { queue, refreshQueue } = useStore('queue', 'refreshQueue');
  const [from, setFrom] = useState<Track[] | null>(null);
  const waiting = from === queue;
  return [() => { if (waiting) return; setFrom(queue); void refreshQueue().finally(() => setFrom((f) => (f === queue ? null : f))); }, waiting];
}
export function RefreshQueue({ size, color = C.dim }: { size: number; color?: string }) {
  const [refresh, waiting] = useRefresh();
  return (
    <Pressable accessibilityLabel="Refresh suggestions" aria-busy={waiting} onPress={refresh} hitSlop={8} style={({ pressed }: any) => [s.iconBtn, pressed && { opacity: 0.6, transform: [{ scale: 0.85 }] }]}>
      {({ hovered }: any) => <Turning on={waiting}><Icon name="refresh" size={size} color={waiting ? C.green : hovered ? C.text : color} /></Turning>}
    </Pressable>
  );
}
export function QueuePanel() {
  const { queue, index, current, playList, setQueueOpen, removeFromQueue } = useStore('queue', 'index', 'current', 'playList', 'setQueueOpen', 'removeFromQueue');
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const dnd = { drag, over, setDrag, setOver };
  const [adding, setAdding] = useState(false);
  const [searching, setSearching] = useState(false); // search results are showing instead of the queue
  const floor = useFloor();
  const upcoming = queue.slice(index + 1);
  const picked = upcoming.map((t, i) => ({ t, i })).filter((x) => !x.t.auto);
  const auto = upcoming.map((t, i) => ({ t, i })).filter((x) => x.t.auto);
  return (
    <Glass style={{ width: 340, marginTop: 16, marginRight: 16, marginBottom: floor, borderRadius: 38, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, paddingLeft: 22, paddingBottom: 8 }}>
        <Text style={{ color: C.text, fontSize: 22, fontFamily: F.displayB, letterSpacing: -0.4 }}>Queue</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {!!current && <RefreshQueue size={18} />}
          <IconBtn name={adding ? 'checkmark' : 'add'} label={adding ? 'Done' : 'Add songs'} size={22} color={adding ? C.green : C.dim} onPress={() => setAdding((v) => !v)} />
          <IconBtn name="close" label="Close" size={22} onPress={() => setQueueOpen(false)} />
        </View>
      </View>
      {adding && <QueueSearch onSearching={setSearching} />}
      {!(adding && searching) && <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 16 }}>
        {current ? (
          <>
            {picked.length > 0 && <Text style={[s.sub, { padding: 8, paddingTop: 16, fontWeight: '700' }]}>Next in queue</Text>}
            {picked.map(({ t, i }) => <DragRow key={t.id + i} qi={index + 1 + i} {...dnd}><QueueRow t={t} active={false} playing={false} onPress={() => playList(queue, index + 1 + i)} onRemove={() => removeFromQueue(index + 1 + i)} /></DragRow>)}
            {picked.length === 0 && auto.length === 0 && <Text style={[s.sub, { padding: 8 }]}>Finding songs you might like…</Text>}
            {auto.length > 0 && (
              <>
                <Text style={[s.sub, { padding: 8, paddingTop: 16, fontWeight: '700' }]}>Suggested for you</Text>
                {auto.map(({ t, i }) => <DragRow key={t.id + i} qi={index + 1 + i} {...dnd}><QueueRow t={t} active={false} playing={false} onPress={() => playList(queue, index + 1 + i)} onRemove={() => removeFromQueue(index + 1 + i)} /></DragRow>)}
              </>
            )}
            {Platform.OS === 'web' && drag !== null && upcoming.length > 0 && (
              <DragRow qi={queue.length} {...dnd}><View style={{ height: 40 }} /></DragRow>
            )}
          </>
        ) : <EmptyState icon="list" title="Your queue is empty" text="Play a song to start a queue." />}
      </ScrollView>}
    </Glass>
  );
}
/** The switch at the end of a menu row. The row is what gets pressed. */
export function Toggle({ on }: { on: boolean }) {
  const [x] = useState(() => new Animated.Value(on ? 1 : 0));
  useEffect(() => { const move = Animated.timing(x, { toValue: on ? 1 : 0, duration: 160, useNativeDriver: Platform.OS !== 'web' }); move.start(); return () => move.stop(); }, [on, x]);
  return (
    <View style={{ width: 46, height: 28, borderRadius: 14, justifyContent: 'center', paddingHorizontal: 3, backgroundColor: on ? C.green : '#4A3D6B' }}>
      <Animated.View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }] }} />
    </View>
  );
}
/** Shows or hides the video of the song playing; absent when the song has none, or videos are switched off. */
export function VideoButton({ size }: { size?: number }) {
  const { hasVideo, videoOn, showVideo } = useStore('hasVideo', 'videoOn', 'showVideo');
  if (!hasVideo) return null;
  return <IconBtn name="videocam-outline" size={size} label="Video" color={videoOn ? C.amber : C.text} onPress={() => showVideo(!videoOn)} />;
}

/* ---------- Desktop: the player docked along the bottom ---------- */
/** What is left of the bar while the mouse is elsewhere: the song, how far it is, and the button to stop it. */
function RestingBar() {
  const { current, duration, next } = useStore('current', 'duration', 'next');
  const position = usePosition();
  if (!current) return null;
  return (
    <View style={{ height: REST.height, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 12 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Art uri={current.art} seed={current.title} by={current.artist} size={48} radius={16} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={s.title}>{current.title}</Text>
          <Text numberOfLines={1} style={s.sub}>{current.artist}</Text>
        </View>
      </View>
      {/* in the middle, as in the whole bar: it stays under the mouse that comes for it */}
      <PlayButton size={46} />
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
        <IconBtn name="play-skip-forward" label="Next" size={24} color={C.text} onPress={() => { tapFeedback(); next(); }} />
        <Heart key={'h' + current.id} t={current} color={C.text} />
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: 30, right: 30, bottom: 2, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.18)' }}>
        <View style={{ width: `${duration > 0 ? Math.min(100, (position / duration) * 100) : 0}%`, height: 2, borderRadius: 1, backgroundColor: C.wave }} />
      </View>
    </View>
  );
}
const REST = { width: 480, height: 70 };

export function PlayBar() {
  const { current, volume, setVolume, message, preview, requestOpen, lyricsOpen, setLyricsOpen, queueOpen, setQueueOpen } = useStore('current', 'volume', 'setVolume', 'message', 'preview', 'requestOpen', 'lyricsOpen', 'setLyricsOpen', 'queueOpen', 'setQueueOpen');
  const { width } = useWindowDimensions(), beside = width > 1360; // the wave beside the buttons, or under them
  const [rest, hover] = useRest(4000, !!current), [room, setRoom] = useState(0);
  const ease = calm() ? {} : { transition: 'width 0.5s cubic-bezier(0.22,1,0.36,1), height 0.5s cubic-bezier(0.22,1,0.36,1), border-radius 0.5s' };
  const full = () => { if (current) openFull(() => setLyricsOpen(false)); };
  return (
    // it keeps its height while the bar is small, so that the page behind does not move
    <View pointerEvents="box-none" onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ height: 92, alignItems: 'center', justifyContent: beside ? 'center' : 'flex-start' }}>
    {!!message && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 100, alignItems: 'center' }}><Enter key={message} y={12}><Text numberOfLines={1} style={s.toast}>{message}</Text></Enter></View>}
    <Glass {...hover} style={[{ width: rest ? REST.width : '100%', height: rest ? REST.height : 92, borderRadius: rest ? 34 : 38, overflow: 'hidden' }, ease] as object}>
    {/* laid out for the whole width all the time: it is uncovered, not squeezed */}
    <View aria-hidden={rest} style={[s.bar, { position: 'absolute', left: '50%', top: '50%', marginTop: -47, width: room ? room - 2 : '100%', marginLeft: room ? -(room - 2) / 2 : '-50%', opacity: rest ? 0 : 1, visibility: rest ? 'hidden' : 'visible', ...(calm() ? {} : { transition: rest ? 'opacity 0.3s, visibility 0.3s' : 'opacity 0.3s' /* there for a click at once */ }) } as object]}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 }}>
        {current && <Enter key={'c' + current.id} y={0} scale={0.7} ms={460} spring><Press accessibilityLabel="Open the full screen player" onPress={full}><Art uri={current.art} seed={current.title} by={current.artist} size={60} radius={20} /></Press></Enter>}
        <Enter key={current?.id ?? ''} x={-10} y={0} style={{ minWidth: 0, flexShrink: 1 }}>
          <Pressable disabled={!current || !(current.rgId || current.releaseId)} onPress={() => current && requestOpen('album', current)} style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
            {({ hovered }: any) => <Text numberOfLines={1} style={[s.title, hovered && current && (current.rgId || current.releaseId) ? { textDecorationLine: 'underline' } : null]}>{current?.title ?? ''}</Text>}
          </Pressable>
          {current && <ArtistLinks t={current} style={s.sub} onOpen={(c) => requestOpen('artist', current, c)} />}
        </Enter>
        {current && <View style={{ flexDirection: 'row' }}><Heart key={'h' + current.id} t={current} /><ShareButton t={current} size={18} /></View>}
      </View>
      {beside ? <Transport /> : <View style={{ flex: 1.2, alignItems: 'center' }}><Transport low /><SeekRow small /></View>}
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: beside ? 4 : 0 }}>
        {beside && <View style={{ flex: 1, minWidth: 0, marginRight: 6 }}><SeekRow /></View>}
        {current && preview && <Text style={s.tag}>PREVIEW</Text>}
        <VideoButton />
        <DevicesButton />
        <IconBtn name="reader-outline" label="Lyrics" color={lyricsOpen ? C.amber : C.text} onPress={() => current && setLyricsOpen(!lyricsOpen)} />
        <IconBtn name="list" label="Queue" color={queueOpen ? C.amber : C.text} onPress={() => setQueueOpen(!queueOpen)} />
        <IconBtn name={volume === 0 ? 'volume-mute' : volume < 0.5 ? 'volume-low' : 'volume-high'} label={volume === 0 ? 'Sound on' : 'Mute'} color={C.text} onPress={() => setVolume(volume === 0 ? 1 : 0)} />
        {beside && <View style={{ width: 84 }}><Slider value={volume} onChange={setVolume} /></View>}
        <IconBtn name="expand-outline" label="Full screen" size={20} color={C.text} onPress={full} />
      </View>
    </View>
    <Show on={rest} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}><RestingBar /></Show>
    </Glass>
    </View>
  );
}

export const s = StyleSheet.create({
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', transition: 'transform 0.18s cubic-bezier(0.34,1.56,0.64,1)' } as object,
  cover: { transition: 'transform 0.28s cubic-bezier(0.22,1,0.36,1)' } as object,
  pill: { height: 40, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 18, borderWidth: 1, borderColor: 'rgba(247,241,255,0.28)' },
  crumb: { paddingHorizontal: 16, paddingTop: 8 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(247,241,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'flex-end', gap: 22, padding: 24, paddingTop: 36 },
  pressed: { backgroundColor: 'rgba(247,241,255,0.16)' },
  under: { flexDirection: 'row', alignItems: 'center' },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 12, marginHorizontal: 8, borderRadius: 18 },
  /** a row in a group, see rowShape */
  tonal: { backgroundColor: C.row, marginHorizontal: 18, marginBottom: 3, minHeight: 66 },
  eqOverlay: { ...StyleSheet.absoluteFill, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 15, fontWeight: '700' },
  sub: { color: C.dim, fontSize: 13, marginTop: 2 },
  quick: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 22, overflow: 'hidden', flex: 1, minWidth: 0 },
  quickTitle: { color: C.text, fontWeight: '700', fontSize: 14, flex: 1, minWidth: 0, paddingRight: 8 },
  card: { borderRadius: 32 },
  cardPlay: { position: 'absolute', right: 8, bottom: 8 },
  cardTitle: { color: C.text, fontWeight: '700', fontSize: 15, marginTop: 12 },
  cardSub: { color: C.dim, fontSize: 13, marginTop: 4, lineHeight: 18 },
  shelfTitle: { color: C.text, fontSize: 23, fontFamily: F.displayB, paddingHorizontal: 18, marginBottom: 8, letterSpacing: -0.5 },
  bar: { height: 92, flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 20, gap: 20, borderRadius: 38 },
  time: { color: isTV ? C.dim : '#EADFF7', fontSize: 11.5, width: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  tag: { color: C.amber, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, backgroundColor: 'rgba(255,181,71,0.14)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' },
  toast: { color: C.text, alignSelf: 'center', backgroundColor: C.cardHover, borderWidth: 1, borderColor: 'rgba(247,241,255,0.12)', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, fontSize: 12.5, fontWeight: '600', marginBottom: 8, overflow: 'hidden' },
  mini: { marginHorizontal: 14, marginBottom: 10, paddingHorizontal: 10, height: 68, justifyContent: 'center', borderRadius: 28 },
  artShadow: { borderRadius: 8, ...(Platform.OS === 'web' ? ({ boxShadow: '0 16px 50px rgba(0,0,0,0.6)' } as object) : { elevation: 16, shadowColor: '#1A0F14', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } }) },
});
