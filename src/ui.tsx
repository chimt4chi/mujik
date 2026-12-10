import React, { useEffect, useRef, useState } from 'react';
import {
  Animated, Easing, FlatList, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { UserError, Credit, artistCredits, resolveArtistId, ArtistPage, Group, Playlist, SearchAll, Track, albumTracks, artistPage, artistPhoto, releaseTracks, findArtistId, playlistTracks } from './api';
import { useStore } from './store';

/* ---------- Theme ---------- */
export const C = {
  bg: '#000000',
  panel: '#121212',
  card: '#181818',
  cardHover: '#282828',
  row: '#1f1f1f',
  text: '#ffffff',
  dim: '#b3b3b3',
  faint: '#727272',
  green: '#1ed760',
  pink: '#f573a0',
};
const NATIVE = Platform.OS !== 'web';
export const useWide = () => useWindowDimensions().width >= 900;
export type IconName = keyof typeof Ionicons.glyphMap;

const PALETTES = ['#503750', '#2a6b4f', '#1e3264', '#8d3b2e', '#477d95', '#5b3a8c', '#af2896', '#7d4b32', '#a07a1e', '#1e6e82'];
const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
export const tint = (seed: string) => PALETTES[hash(seed) % PALETTES.length];

const fmt = (s: number) => (isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

/* ---------- Artwork (generated tile when there is no cover) ---------- */
export function Art({ uri, size, seed = '', round, radius = 4 }: { uri?: string; size: number; seed?: string; round?: boolean; radius?: number }) {
  // Which uri failed to load, so a new uri is tried again without an effect.
  const [failed, setFailed] = useState('');
  const r = round ? size / 2 : radius;
  if (uri && failed !== uri) {
    return <Image source={{ uri }} onError={() => setFailed(uri)} style={{ width: size, height: size, borderRadius: r, backgroundColor: C.cardHover }} />;
  }
  return (
    <LinearGradient colors={[tint(seed), '#121212']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={{ width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons name={round ? 'person' : 'musical-notes'} size={size * 0.4} color="rgba(255,255,255,0.7)" />
    </LinearGradient>
  );
}

/* ---------- Small pieces ---------- */
export function IconBtn({ name, onPress, size = 22, color = C.dim, style }: { name: IconName; onPress: () => void; size?: number; color?: string; style?: object }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={({ hovered, pressed }: any) => [s.iconBtn, { opacity: pressed ? 0.6 : 1 }, style]}>
      {({ hovered }: any) => <Ionicons name={name} size={size} color={hovered ? C.text : color} />}
    </Pressable>
  );
}

export function Pill({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ hovered }: any) => [s.pill, active ? { backgroundColor: C.green } : { backgroundColor: hovered ? '#3a3a3a' : '#2a2a2a' }]}>
      <Text style={{ color: active ? '#000' : C.text, fontWeight: '600', fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function GreenPlay({ onPress, size = 48, icon = 'play' }: { onPress: () => void; size?: number; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} style={({ hovered, pressed }: any) => [
      { width: size, height: size, borderRadius: size / 2, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
      hovered && { transform: [{ scale: 1.06 }] }, pressed && { transform: [{ scale: 0.96 }] },
    ]}>
      <Ionicons name={icon} size={size * 0.5} color="#000" style={icon === 'play' ? { marginLeft: size * 0.05 } : undefined} />
    </Pressable>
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

function Skeleton() {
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
      {Array.from({ length: 8 }).map((_, i) => (
        <Animated.View key={i} style={[s.trackRow, { opacity: o }]}>
          <View style={{ width: 44, height: 44, borderRadius: 4, backgroundColor: '#2a2a2a' }} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ height: 12, width: `${50 + ((i * 13) % 35)}%`, borderRadius: 6, backgroundColor: '#2a2a2a' }} />
            <View style={{ height: 10, width: '30%', borderRadius: 5, backgroundColor: '#222' }} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: 40, gap: 10 }}>
      <Ionicons name={icon} size={56} color={C.faint} />
      <Text style={{ color: C.text, fontSize: 22, fontWeight: '800', textAlign: 'center' }}>{title}</Text>
      {!!text && <Text style={{ color: C.dim, textAlign: 'center', lineHeight: 21, maxWidth: 360 }}>{text}</Text>}
    </View>
  );
}

/* ---------- Home: quick picks + cards + shelves ---------- */
export function QuickPick({ t, onPress }: { t: Track; onPress: () => void }) {
  const { current, playing } = useStore();
  const active = current?.id === t.id;
  return (
    <Pressable onPress={onPress} style={({ hovered }: any) => [s.quick, hovered && { backgroundColor: 'rgba(255,255,255,0.2)' }]}>
      {({ hovered }: any) => (
        <>
          <Art uri={t.art} seed={t.title} size={56} radius={0} />
          <Text numberOfLines={2} style={[s.quickTitle, active && { color: C.green }]}>{t.title}</Text>
          {active && playing ? <View style={{ marginRight: 14 }}><Equalizer active /></View>
            : hovered ? <View style={{ marginRight: 8 }}><GreenPlay size={36} onPress={onPress} /></View> : null}
        </>
      )}
    </Pressable>
  );
}

export function Card({ title, sub, art, round, onPress, active, size = 160 }: {
  title: string; sub: string; art?: string; round?: boolean; onPress: () => void; active?: boolean; size?: number;
}) {
  const { playing } = useStore();
  return (
    <Pressable onPress={onPress} style={({ hovered }: any) => [s.card, { width: size + 24 }, hovered && { backgroundColor: C.cardHover }]}>
      {({ hovered }: any) => (
        <>
          <View>
            <Art uri={art} seed={title} size={size} round={round} radius={8} />
            {(hovered || active) && (
              <View style={s.cardPlay}>
                <GreenPlay size={44} onPress={onPress} icon={active && playing ? 'pause' : 'play'} />
              </View>
            )}
          </View>
          <Text numberOfLines={1} style={[s.cardTitle, active && { color: C.green }]}>{title}</Text>
          <Text numberOfLines={2} style={s.cardSub}>{sub}</Text>
        </>
      )}
    </Pressable>
  );
}

export function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <Text style={s.shelfTitle}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12 }}>{children}</ScrollView>
    </View>
  );
}

/* ---------- Track row (flat list like Spotify) ---------- */
/** Lets any row inside a Browser open an artist page. */
const ArtistNav = React.createContext<{ artist: (name: string, id?: string, full?: string) => void; album: (t: Track) => void }>({ artist: () => {}, album: () => {} });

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

function TrackRow({ t, i, tracks, wide }: { t: Track; i: number; tracks: Track[]; wide: boolean }) {
  const { current, playing, playList, enqueue, toggleFav, isFav } = useStore();
  const active = current?.id === t.id;
  const fav = isFav(t);
  return (
    <Pressable onPress={() => playList(tracks, i)} style={({ hovered }: any) => [s.trackRow, hovered && { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
      {({ hovered }: any) => (
        <>
          {wide && (
            <View style={{ width: 28, alignItems: 'center' }}>
              {hovered ? <Ionicons name="play" size={16} color={C.text} />
                : active && playing ? <Equalizer active />
                : <Text style={{ color: active ? C.green : C.dim, fontSize: 15 }}>{i + 1}</Text>}
            </View>
          )}
          <View>
            <Art uri={t.art} seed={t.title} size={44} />
            {!wide && active && playing && (
              <View style={s.eqOverlay}><Equalizer active /></View>
            )}
          </View>
          <View style={{ flex: 2, minWidth: 0 }}>
            <Text numberOfLines={1} style={[s.title, active && { color: C.green }]}>{t.title}</Text>
            <ArtistLink t={t} style={s.sub} />
          </View>
          {wide && <AlbumLink t={t} />}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
            {(hovered || fav || !wide) && <IconBtn name={fav ? 'heart' : 'heart-outline'} size={20} color={fav ? C.green : C.dim} onPress={() => toggleFav(t)} />}
            {wide && hovered && <IconBtn name="add" size={22} onPress={() => enqueue(t)} />}
            {wide && <Text style={[s.sub, { width: 46, textAlign: 'right', marginTop: 0 }]}>{t.ms ? fmt(t.ms / 1000) : ''}</Text>}
          </View>
        </>
      )}
    </Pressable>
  );
}

/* ---------- Pages / drill-down browsing ---------- */
export type Items = { tracks: Track[] } | { groups: Group[] } | { playlists: Playlist[] } | { all: SearchAll } | { artist: ArtistPage };
export type Page = { title: string; load: () => Promise<Items>; label?: string };

export function Browser({ root, empty, header }: { root: Page | null; empty?: React.ReactNode; header?: React.ReactNode }) {
  // Pages drilled into on top of `root`. Tying them to the root they came from
  // means a new root clears them on its own, with no reset effect.
  const [over, setOver] = useState<{ root: Page | null; pages: Page[] }>({ root, pages: [] });
  const [res, setRes] = useState<{ page: Page | null; items: Items | null; err: string }>({ page: null, items: null, err: '' });
  const { playList } = useStore();
  const wide = useWide();

  const pushed = over.root === root ? over.pages : [];
  const page: Page | null = pushed.length ? pushed[pushed.length - 1] : root;

  useEffect(() => {
    if (!page) return;
    let live = true;
    page.load()
      .then((r) => { if (live) setRes({ page, items: r, err: '' }); })
      .catch((e) => { if (live) setRes({ page, items: null, err: e instanceof UserError ? e.message : 'Check your connection and try again.' }); });
    return () => { live = false; };
  }, [page]);

  // Results belong to the page that asked for them; until they arrive, it's loading.
  const ready = !!page && res.page === page;
  const items = ready ? res.items : null;
  const err = ready ? res.err : '';
  const loading = !!page && !ready;

  const push = (title: string, load: () => Promise<Items>, label?: string) => setOver({ root, pages: [...pushed, { title, load, label }] });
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
    render = (t: Track, i) => <TrackRow t={t} i={i} tracks={tracks} wide={wide} />;
    if (drilled && tracks.length && page) {
      hero = (
        <View>
          <LinearGradient colors={[tint(page.title), 'rgba(18,18,18,0)']} style={[s.hero, !wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Art uri={tracks[0].art} seed={page.title} size={wide ? 190 : 150} radius={6} />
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
    render = (g: Group) => (
      <Pressable onPress={() => openGroup(g)}
        style={({ hovered }: any) => [s.trackRow, { paddingVertical: 8 }, hovered && { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
        <Art uri={g.art} seed={g.title} size={56} round={g.kind === 'artist'} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={s.title}>{g.title}</Text>
          <Text numberOfLines={1} style={s.sub}>{g.kind === 'artist' ? `Artist${g.sub !== 'Artist' ? ' · ' + g.sub : ''}` : g.sub}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={C.faint} />
      </Pressable>
    );
  } else if (items && 'playlists' in items) {
    list = items.playlists;
    render = (p: Playlist) => (
      <Pressable onPress={() => push(p.title, async () => ({ tracks: await playlistTracks(p.id) }), 'Playlist')}
        style={({ hovered }: any) => [s.trackRow, { paddingVertical: 8 }, hovered && { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
        <Art seed={p.title} size={56} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={s.title}>{p.title}</Text>
          <Text numberOfLines={1} style={s.sub}>Playlist{p.note ? ' · ' + p.note : ''}</Text>
        </View>
      </Pressable>
    );
  }

  return (
    <ArtistNav.Provider value={{ artist: openArtist, album: openAlbum }}>
    <View style={{ flex: 1 }}>
      {pushed.length > 0 && (
        <View style={s.crumb}>
          <Pressable onPress={() => setOver({ root, pages: pushed.slice(0, -1) })} style={s.back}>
            <Ionicons name="chevron-back" size={22} color={C.text} />
          </Pressable>
        </View>
      )}
      {loading && <Skeleton />}
      {!!err && <EmptyState icon="cloud-offline-outline" title="Couldn’t load that" text={err} />}
      {!loading && !err && !page && empty}
      {!loading && !err && items && !isAll && list.length === 0 && <EmptyState icon="albums-outline" title="Nothing here yet" />}
      <FlatList data={list} keyExtractor={(x, i) => x.id + ':' + i} renderItem={({ item, index }) => render(item, index)}
        ListHeaderComponent={<>{header}{hero}</>}
        contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false} />
    </View>
    </ArtistNav.Provider>
  );
}

/** Loads an artist's photo in the background; '' until it arrives (or when there isn't one). */
function useArtistPhoto(id?: string, name?: string): string {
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
  const photo = useArtistPhoto(g.id, g.title);
  return <Card round title={g.title} sub="Artist" art={photo} onPress={() => open(g)} />;
}

/* ---------- Spotify-style "All" search results: Top result, Songs, Artists, Albums ---------- */
function SectionTitle({ children }: { children: string }) {
  return <Text style={{ color: C.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.4, marginTop: 24, marginBottom: 8, paddingHorizontal: 20 }}>{children}</Text>;
}

function ArtistView({ a, open }: { a: ArtistPage; open: (g: Group) => void }) {
  const { playList } = useStore();
  const wide = useWide();
  const photo = useArtistPhoto(a.id);
  return (
    <View>
      <LinearGradient colors={[tint(a.name), 'rgba(18,18,18,0)']} style={[s.hero, !wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
        <Art uri={photo} seed={a.name} size={wide ? 190 : 130} round />
        <View style={{ flex: 1, justifyContent: 'flex-end', gap: 6 }}>
          <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>ARTIST</Text>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: wide ? 56 : 34, fontWeight: '900', letterSpacing: -1.5 }}>{a.name}</Text>
        </View>
      </LinearGradient>
      {!!a.songs.length && (
        <>
          <View style={{ paddingHorizontal: 20, paddingBottom: 4 }}><GreenPlay size={56} onPress={() => playList(a.songs, 0)} /></View>
          <SectionTitle>Popular</SectionTitle>
          {a.songs.slice(0, 10).map((t, i) => <TrackRow key={t.id + i} t={t} i={i} tracks={a.songs} wide={wide} />)}
        </>
      )}
      {!!a.albums.length && (
        <Shelf title="Albums">
          {a.albums.map((g) => <Card key={g.id} title={g.title} sub={g.sub} art={g.art} onPress={() => open(g)} />)}
        </Shelf>
      )}
      {!a.songs.length && !a.albums.length && <EmptyState icon="albums-outline" title="Nothing here yet" />}
    </View>
  );
}

function AllResults({ r, open }: { r: SearchAll; open: (g: Group) => void }) {
  const { playList } = useStore();
  const wide = useWide();
  const topT = r.top.track, topA = r.top.artist;
  const topPhoto = useArtistPhoto(topA?.id, topA?.title); // hooks must run before any early return
  if (!topT && !topA && !r.songs.length) return <EmptyState icon="search" title="No results" text="Try a different spelling or fewer words." />;
  return (
    <View style={{ paddingBottom: 8 }}>
      {(topT || topA) && (
        <View style={{ flexDirection: wide ? 'row' : 'column' }}>
          <View style={{ flex: wide ? 2 : undefined }}>
            <SectionTitle>Top result</SectionTitle>
            <Pressable onPress={() => topA ? open(topA) : topT && playList(r.songs, 0)}
              style={({ hovered }: any) => [{ marginHorizontal: wide ? 20 : 16, padding: wide ? 20 : 14, borderRadius: 8, backgroundColor: C.card, gap: wide ? 12 : 14 }, !wide && { flexDirection: 'row', alignItems: 'center' }, hovered && { backgroundColor: C.cardHover }]}>
              <Art uri={topA ? topPhoto : topT?.art} seed={topA?.title || topT?.title || ''} size={wide ? 92 : 72} round={!!topA} />
              <View style={{ flex: wide ? undefined : 1, minWidth: 0, gap: 8 }}>
              <Text numberOfLines={2} style={{ color: C.text, fontSize: wide ? 30 : 22, fontWeight: '800', letterSpacing: -0.6 }}>{topA?.title || topT?.title}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {!!topT && <Text numberOfLines={1} style={{ color: C.dim, fontSize: 14, flexShrink: 1 }}>{topT.artist}</Text>}
                <View style={{ backgroundColor: 'rgba(0,0,0,0.4)', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14 }}>
                  <Text style={{ color: C.text, fontSize: 12, fontWeight: '700' }}>{topA ? 'Artist' : 'Song'}</Text>
                </View>
              </View>
              </View>
            </Pressable>
          </View>
          {!!r.songs.length && (
            <View style={{ flex: wide ? 3 : undefined }}>
              <SectionTitle>Songs</SectionTitle>
              {r.songs.slice(0, 4).map((t, i) => <TrackRow key={t.id + i} t={t} i={i} tracks={r.songs} wide={false} />)}
            </View>
          )}
        </View>
      )}
      {!topT && !topA && !!r.songs.length && (
        <>
          <SectionTitle>Songs</SectionTitle>
          {r.songs.slice(0, 4).map((t, i) => <TrackRow key={t.id + i} t={t} i={i} tracks={r.songs} wide={false} />)}
        </>
      )}
      {!!r.artists.length && (
        <Shelf title="Artists">
          {r.artists.map((g) => <ArtistCard key={g.id} g={g} open={open} />)}
        </Shelf>
      )}
      {!!r.albums.length && (
        <Shelf title="Albums">
          {r.albums.map((g) => <Card key={g.id} title={g.title} sub={g.sub} art={g.art} onPress={() => open(g)} />)}
        </Shelf>
      )}
    </View>
  );
}

/* ---------- Sliders ---------- */
function Slider({ value, onChange, height = 4, knob = true }: { value: number; onChange: (v: number) => void; height?: number; knob?: boolean }) {
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const box = useRef<any>(null);
  const left = useRef(0);
  const pct = Math.max(0, Math.min(1, drag ?? value));
  // locationX is relative to whichever child was hit, so use page coordinates against the track's measured left edge.
  const at = (e: any) => Math.max(0, Math.min(1, (e.nativeEvent.pageX - left.current) / w));
  const start = (e: any) => {
    box.current?.measureInWindow((x: number) => { left.current = x; const v = at(e); setDrag(v); onChange(v); });
  };
  return (
    <View ref={box} style={{ height: 20, justifyContent: 'center', flex: 1 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={start}
      onResponderMove={(e) => { const v = at(e); setDrag(v); onChange(v); }}
      onResponderRelease={() => setDrag(null)} onResponderTerminate={() => setDrag(null)}>
      {(() => { const hovered = drag !== null; return (
        <View>
          <View style={{ height, borderRadius: height, backgroundColor: '#4d4d4d', overflow: 'hidden' }}>
            <View style={{ height, width: `${pct * 100}%`, backgroundColor: hovered ? C.green : C.text }} />
          </View>
          {knob && hovered && <View style={{ position: 'absolute', left: Math.max(0, pct * w - 6), top: (height - 12) / 2, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff' }} />}
        </View>
      ); })()}
    </View>
  );
}

function Transport({ big }: { big?: boolean }) {
  const { playing, togglePlay, next, prev, shuffle, repeat, toggleShuffle, cycleRepeat } = useStore();
  const sz = big ? 34 : 22;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: big ? 24 : 16 }}>
      <IconBtn name="shuffle" size={big ? 26 : 20} color={shuffle ? C.green : C.dim} onPress={toggleShuffle} />
      <IconBtn name="play-skip-back" size={sz} color={big ? C.text : C.dim} onPress={prev} />
      <Pressable onPress={togglePlay} style={({ hovered }: any) => [{
        width: big ? 68 : 36, height: big ? 68 : 36, borderRadius: 34, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
      }, hovered && { transform: [{ scale: 1.06 }] }]}>
        <Ionicons name={playing ? 'pause' : 'play'} size={big ? 34 : 20} color="#000" style={playing ? undefined : { marginLeft: big ? 4 : 2 }} />
      </Pressable>
      <IconBtn name="play-skip-forward" size={sz} color={big ? C.text : C.dim} onPress={next} />
      <View>
        <IconBtn name="repeat" size={big ? 26 : 20} color={repeat === 'off' ? C.dim : C.green} onPress={cycleRepeat} />
        {repeat === 'one' && <Text style={{ position: 'absolute', right: -2, top: -2, color: C.green, fontSize: 10, fontWeight: '900' }}>1</Text>}
      </View>
    </View>
  );
}

/* ---------- Desktop bottom bar ---------- */
export function PlayBar() {
  const { current, position, duration, seek, volume, setVolume, toggleFav, isFav, message, preview, requestOpen } = useStore();
  return (
    <View style={s.bar}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minWidth: 0 }}>
        {current && <Art uri={current.art} seed={current.title} size={56} />}
        <View style={{ minWidth: 0, flexShrink: 1 }}>
          <Pressable disabled={!current || !(current.rgId || current.releaseId)} onPress={() => current && requestOpen('album', current)} style={{ alignSelf: 'flex-start', maxWidth: '100%' }}>
            {({ hovered }: any) => <Text numberOfLines={1} style={[s.title, hovered && current && (current.rgId || current.releaseId) ? { textDecorationLine: 'underline' } : null]}>{current?.title ?? ''}</Text>}
          </Pressable>
          {current && <ArtistLinks t={current} style={s.sub} onOpen={(c) => requestOpen('artist', current, c)} />}
        </View>
        {current && <IconBtn name={isFav(current) ? 'heart' : 'heart-outline'} size={20} color={isFav(current) ? C.green : C.dim} onPress={() => toggleFav(current)} />}
      </View>
      <View style={{ flex: 1.4, alignItems: 'center', gap: 6, maxWidth: 640 }}>
        <Transport />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, width: '100%' }}>
          <Text style={s.time}>{fmt(position)}</Text>
          <Slider value={duration > 0 ? position / duration : 0} onChange={(v) => duration > 0 && seek(v * duration)} />
          <Text style={s.time}>{fmt(duration)}</Text>
        </View>
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        {!!message && <Text numberOfLines={1} style={[s.sub, { marginTop: 0, flexShrink: 1 }]}>{message}</Text>}
        {current && preview && <Text style={s.tag}>PREVIEW</Text>}
        <IconBtn name="list" onPress={() => requestOpen('queue')} />
        <IconBtn name={volume === 0 ? 'volume-mute' : volume < 0.5 ? 'volume-low' : 'volume-high'} onPress={() => setVolume(volume === 0 ? 1 : 0)} />
        <View style={{ width: 100 }}><Slider value={volume} onChange={setVolume} /></View>
      </View>
    </View>
  );
}

/* ---------- Mobile mini player + full-screen Now Playing ---------- */
export function MiniPlayer() {
  const { current, playing, togglePlay, position, duration, toggleFav, isFav, message, shuffle, repeat, toggleShuffle, cycleRepeat } = useStore();
  const [open, setOpen] = useState(false);
  if (!current) return !!message ? <Text style={s.toast}>{message}</Text> : null;
  const bg = tint(current.title);
  return (
    <>
      {!!message && <Text style={s.toast} numberOfLines={1}>{message}</Text>}
      <Pressable onPress={() => setOpen(true)} style={[s.mini, { backgroundColor: bg }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Art uri={current.art} seed={current.title} size={40} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={s.title}>{current.title}</Text>
            <Text numberOfLines={1} style={[s.sub, { color: 'rgba(255,255,255,0.7)' }]}>{current.artist}</Text>
          </View>
          <IconBtn name={isFav(current) ? 'heart' : 'heart-outline'} color={isFav(current) ? C.green : C.text} onPress={() => toggleFav(current)} />
          <IconBtn name={playing ? 'pause' : 'play'} size={28} color={C.text} onPress={togglePlay} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 }}>
          <IconBtn name="shuffle" size={18} color={shuffle ? C.green : 'rgba(255,255,255,0.8)'} onPress={toggleShuffle} />
          <View style={{ flex: 1, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.3)' }}>
            <View style={{ height: 2, borderRadius: 1, backgroundColor: '#fff', width: `${duration > 0 ? Math.min(100, (position / duration) * 100) : 0}%` }} />
          </View>
          <View>
            <IconBtn name="repeat" size={18} color={repeat === 'off' ? 'rgba(255,255,255,0.8)' : C.green} onPress={cycleRepeat} />
            {repeat === 'one' && <Text style={{ position: 'absolute', right: -2, top: -2, color: C.green, fontSize: 9, fontWeight: '900' }}>1</Text>}
          </View>
        </View>
      </Pressable>
      <NowPlaying visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

function NowPlaying({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { current, position, duration, seek, preview, toggleFav, isFav, requestOpen } = useStore();
  const { width } = useWindowDimensions();
  const art = Math.min(width - 48, 380);
  if (!current) return null;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <LinearGradient colors={[tint(current.title), '#121212', '#121212']} locations={[0, 0.7, 1]} style={{ flex: 1, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 520, flex: 1, padding: 24, paddingTop: 40 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <IconBtn name="chevron-down" size={28} color={C.text} onPress={onClose} />
            <Text style={{ color: C.text, fontWeight: '700', fontSize: 13 }}>Now playing</Text>
            <View style={{ width: 40 }} />
          </View>
          <View style={{ alignItems: 'center', marginTop: 28 }}>
            <View style={s.artShadow}><Art uri={current.art} seed={current.title} size={art} radius={8} /></View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 34 }}>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={2} style={{ color: C.text, fontSize: 24, fontWeight: '800' }}>{current.title}</Text>
              <View style={{ marginTop: 4 }}><ArtistLinks t={current} style={{ color: C.dim, fontSize: 16 }} onOpen={(c) => { onClose(); requestOpen('artist', current, c); }} /></View>
            </View>
            <IconBtn name={isFav(current) ? 'heart' : 'heart-outline'} size={28} color={isFav(current) ? C.green : C.text} onPress={() => toggleFav(current)} />
          </View>
          <View style={{ marginTop: 18 }}>
            <Slider value={duration > 0 ? position / duration : 0} onChange={(v) => duration > 0 && seek(v * duration)} height={4} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
              <Text style={s.time}>{fmt(position)}</Text>
              <Text style={s.time}>{fmt(duration)}</Text>
            </View>
          </View>
          <View style={{ alignItems: 'center', marginTop: 8 }}><Transport big /></View>
          {preview && <Text style={[s.tag, { alignSelf: 'center', marginTop: 24 }]}>30-SECOND PREVIEW</Text>}
        </View>
      </LinearGradient>
    </Modal>
  );
}

export const s = StyleSheet.create({
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 7 },
  crumb: { paddingHorizontal: 16, paddingTop: 8 },
  back: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'flex-end', gap: 22, padding: 24, paddingTop: 36 },
  trackRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, paddingHorizontal: 12, marginHorizontal: 8, borderRadius: 6 },
  eqOverlay: { ...StyleSheet.absoluteFill, borderRadius: 4, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  title: { color: C.text, fontSize: 15, fontWeight: '600' },
  sub: { color: C.dim, fontSize: 13, marginTop: 2 },
  quick: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, borderRadius: 6, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.1)', flex: 1, minWidth: 0 },
  quickTitle: { color: C.text, fontWeight: '700', fontSize: 14, flex: 1, minWidth: 0, paddingRight: 8 },
  card: { padding: 12, borderRadius: 8, backgroundColor: C.card },
  cardPlay: { position: 'absolute', right: 8, bottom: 8 },
  cardTitle: { color: C.text, fontWeight: '700', fontSize: 15, marginTop: 12 },
  cardSub: { color: C.dim, fontSize: 13, marginTop: 4, lineHeight: 18 },
  shelfTitle: { color: C.text, fontSize: 24, fontWeight: '800', paddingHorizontal: 20, marginBottom: 10, letterSpacing: -0.4 },
  bar: { height: 84, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 16, backgroundColor: C.bg },
  time: { color: C.dim, fontSize: 11.5, width: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
  tag: { color: C.green, fontSize: 11, fontWeight: '800', letterSpacing: 1, borderWidth: 1, borderColor: C.green, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  toast: { color: '#000', alignSelf: 'center', backgroundColor: '#fff', borderRadius: 6, paddingHorizontal: 12, paddingVertical: 6, fontSize: 12.5, fontWeight: '600', marginBottom: 6, overflow: 'hidden' },
  mini: { marginHorizontal: 8, marginBottom: 6, padding: 8, paddingBottom: 8, borderRadius: 8 },
  artShadow: { borderRadius: 8, ...(Platform.OS === 'web' ? ({ boxShadow: '0 16px 50px rgba(0,0,0,0.6)' } as object) : { elevation: 16, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } }) },
});
