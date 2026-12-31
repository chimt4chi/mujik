/**
 * Mujik on a television. Made for cheap TVs with little memory: one page is mounted at a time, only the rows and cards near the focus
 * are there, more of them come while the remote rests (quiet.ts), and a press draws again just the two buttons it concerns. Nothing moves
 * except the page that scrolls. Covers are asked for in the size they are shown. The glass is
 * see-through without a blur or shadows, over one ready-made picture. Pages read
 * single values out of the store (usePick) instead of being drawn again at each change.
 */
import React, { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Image, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Group, SearchAll, Track, albumTracks, artistPage, audiusTrending, findCover, follow, resolveArtistId, searchAll, suggest, trending } from './api';
import { signIn, useSignInInfo, signOut, useAuth, userLabel } from './auth';
import { pushBack } from './back';
import { useConnect } from './connect';
import { Shelves, greeting, useBecause, useForYou, useOften, useTasteShelves } from './home';
import { DISCLAIMER, SHORT } from './Legal';
import { Icon } from './icon';
import { HEARS } from './ears';
import { usePlaylists } from './playlists';
import { GENRES, LANGUAGES, Prefs, savePrefs, showPrefs } from './prefs';
import { shown, useAt } from './position';
import { whenQuiet } from './quiet';
import { peek, useLiked, usePick } from './store';
import { actFor, playerAct, useKeys } from './shortcuts';
import { SCRIPT_NAMES } from './translit';
import { TONGUES, Weights, setTongue, useMeaning, useTongue } from './meaning';
import { LOOKS, LOOK_KEYS, setLook, useLook } from './looks';
import { SungLine, paceOf } from './sung';
import { localDoc } from './persist';
import { d } from './tv';
import { Focusable, listenToRemote, useRemote } from './tvfocus';
import { AppMark, C, F, IconName, Signature, fmt, setLetters, softPair, useLong, useLyrics, useRefresh } from './ui';
import { checkNow, updateLabel } from './updates';
import { sendReport, startBugs } from './bugs';
import { songLink } from './sent';
import { rowsOf } from './qr';
import { AREAS } from './ReportBug';
import { artAt } from './art';
import { Conversation, Talk, converse } from './voice';
import { setVideoOpen, setVideoRect, setVideosOn, useVideoOpen, useVideoReady, useVideosOn } from './video';

const appVersion = require('../version.json').version as string;
const LOADING = 'Loading…';
const NO_PREFS: Prefs = { languages: [], genres: [], artists: [] };
const NOTHING: Track = { id: '', title: '', artist: '', album: '', art: '', ms: 0 };

/* ---------- Pieces ---------- */
/** A pane of glass, and one the remote points at. */
const GLASS = 'rgba(255,255,255,0.08)', EDGE = 'rgba(255,255,255,0.16)', LIT = 'rgba(255,255,255,0.2)', INK = '#1A0F14';
/** Fills the screen, also the part that `screen` leaves free. */
const Evening = () => <Image source={require('../assets/evening.jpg')} resizeMode="stretch" fadeDuration={0} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />;
const Cover = memo(function Cover({ uri, size, title, by, round, radius = 16 }: { uri?: string; size: number; title: string; by?: string; round?: boolean; radius?: number }) {
  const [bad, setBad] = useState('');
  const [found, setFound] = useState('');
  const missing = !uri || bad === uri;
  useEffect(() => {
    if (!missing || !by) return;
    let live = true;
    findCover(title, by).then((u) => { if (live && u) setFound(u); }).catch(() => {});
    return () => { live = false; };
  }, [missing, title, by]);
  const src = missing ? found : uri!;
  const box = { width: d(size), height: d(size), borderRadius: d(round ? size / 2 : radius), backgroundColor: C.cardHover };
  if (src && src !== bad) return <Image source={{ uri: artAt(src, size > 150 ? 480 : 226) }} resizeMethod="resize" fadeDuration={0} onError={() => setBad(src)} style={box} />;
  return <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}><Icon name={round ? 'person' : 'musical-notes'} size={d(size * 0.35)} color={C.faint} /></View>;
});

/** `main`: what most people come for, in coral; `on`: chosen, in amber. */
function Button({ label, icon, onPress, grab, on, main }: { label: string; icon?: IconName; onPress: () => void; grab?: boolean; on?: boolean; main?: boolean }) {
  const ink = (f: boolean) => (f || main ? INK : on ? C.onAmber : C.text);
  return (
    <Focusable label={label} onPress={onPress} grab={grab} style={[st.button, on && { backgroundColor: C.amber, borderColor: C.amber }, main && { backgroundColor: C.green, borderColor: C.green }]} focused={{ backgroundColor: C.text }}>
      {(f) => <>
        {!!icon && <Icon name={icon} size={d(16)} color={ink(f)} />}
        <Text style={{ color: ink(f), fontSize: d(14), fontWeight: '700' }}>{label}</Text>
      </>}
    </Focusable>
  );
}
const Note = ({ children }: { children: string }) => <Text style={{ color: C.dim, fontSize: d(15), padding: d(16) }}>{children}</Text>;

const CARD = 140, GAP = 8;
type CardItem = { key: string; title: string; sub: string; art: string; by?: string; round?: boolean; open: () => void };
const TvCard = memo(function TvCard({ c, i, grab, onFocus }: { c: CardItem; i: number; grab: boolean; onFocus: (key: string, i: number) => void }) {
  return (
    <Focusable label={`${c.title}, ${c.sub}`} onPress={c.open} grab={grab} onFocus={() => onFocus(c.key, i)} style={st.card} focused={st.lit}>
      <Cover uri={c.art} size={CARD - 14} title={c.title} by={c.by} round={c.round} radius={18} />
      <Text numberOfLines={1} style={st.cardTitle}>{c.title}</Text>
      <Text numberOfLines={1} style={st.cardSub}>{c.sub}</Text>
    </Focusable>
  );
});
/** Cards of a row: what fits the screen first, a few more while the remote rests, and the others as the focus gets near them. */
const FIRST = 7, SPARE = 5;
function Cards({ items, grab, onFocus }: { items: CardItem[]; grab: string | null; onFocus: (key: string) => void }) {
  const [count, setCount] = useState(() => Math.max(FIRST, items.findIndex((x) => x.key === grab) + SPARE));
  useEffect(() => (count === FIRST && items.length > FIRST ? whenQuiet(() => startTransition(() => setCount((n) => n + SPARE))) : undefined), [count, items.length]);
  const near = useCallback((key: string, i: number) => { onFocus(key); setCount((n) => (i + SPARE > n ? n + SPARE : n)); }, [onFocus]);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'flex-start' }}>
      {items.slice(0, count).map((c, i) => <TvCard key={c.key} c={c} i={i} grab={grab === c.key} onFocus={near} />)}
    </ScrollView>
  );
}
/** `near`: false while it is far from the focus. It keeps its place then, without its cards. */
const Row = memo(function Row({ title, items, grab, onFocus, near = true }: { title: string; items: CardItem[]; grab: string | null; onFocus: (key: string, row: string) => void; near?: boolean }) {
  const focus = useCallback((key: string) => onFocus(key, title), [onFocus, title]);
  return <View style={{ height: d(ROW) }}><Text numberOfLines={1} style={st.rowTitle}>{title}</Text>{near && <Cards items={items} grab={grab} onFocus={focus} />}</View>;
});
const ROW = 218, HELLO = 48; // the greeting above them
const songCards = (row: string, tracks: Track[], made: boolean): CardItem[] => tracks.slice(0, 20).map((t, i) => ({
  key: `${row}|${t.id}|${i}`, title: t.title, sub: t.artist, art: t.art, by: t.artist, open: () => { peek().playList(tracks, i, made); },
}));

/* ---------- Pages ---------- */
type Tab = 'home' | 'search' | 'liked' | 'playlists' | 'account';
type Detail = { title: string; /** what comes next, kept up to date */ next?: true; load: () => Promise<{ tracks: Track[]; albums?: Group[] }> };
type Go = { open: (p: Detail) => void; player: () => void; tastes: () => void };

const openGroup = (go: Go, g: Group) => go.open({ title: g.title, load: async () => {
  if (g.kind === 'album') return { tracks: await albumTracks(g.id) };
  const id = await resolveArtistId(g.title, { name: g.title, id: g.id });
  if (!id) return { tracks: [] };
  const a = await artistPage(id, g.title);
  return { tracks: a.songs, albums: a.albums };
} });
const groupCards = (go: Go, row: string, l: Group[]): CardItem[] => l.slice(0, 15).map((g, i) => ({ key: `${row}|${g.id}|${i}`, title: g.title, sub: g.kind === 'artist' ? 'Artist' : g.sub, art: g.art, round: g.kind === 'artist', open: () => openGroup(go, g) }));

/** `active` turns false while another page covers this one; the button that was used last then gets the focus back. */
function useFocusMemory(active: boolean) {
  const last = useRef('');
  const [grab, setGrab] = useState<string | null>(null);
  const was = useRef(active);
  useEffect(() => {
    if (active === was.current) return;
    was.current = active;
    const t = setTimeout(() => setGrab(active ? last.current : null), 0);
    return () => clearTimeout(t);
  }, [active]);
  const onFocus = useCallback((k: string) => { last.current = k; }, []);
  return { grab, onFocus };
}

function Home({ prefs, active }: { prefs: Prefs; active: boolean }) {
  const mine = useTasteShelves(prefs), because = useBecause(), forYou = useForYou(), often = useOften();
  const liked = usePick((s) => s.favs);
  const favs = useMemo(() => [...liked].reverse(), [liked]);
  const [more, setMore] = useState<Shelves>([]);
  useEffect(() => {
    let live = true;
    void Promise.all([audiusTrending(20).catch(() => [] as Track[]), trending().catch(() => [] as Track[])]).then(([a, l]) => {
      if (live) setMore([{ title: 'Trending indie tracks', tracks: a }, { title: 'Popular worldwide this week', tracks: l }]);
    });
    return () => { live = false; };
  }, []);
  const rows = useMemo(() => (mine === null ? [] : [{ title: 'Played often', tracks: often }, ...forYou, ...because, ...mine, { title: 'Your liked songs', tracks: favs }, ...more])
    .filter((r) => r.tracks.length > 0).map((r) => ({ title: r.title, items: songCards(r.title, r.tracks, r.tracks !== favs) })), [mine, because, forYou, often, favs, more]);
  const { grab, onFocus: remember } = useFocusMemory(active);
  const first = rows[0]?.items[0]?.key;
  // The first card has the focus when the page opens. Rows that arrive above it take it over, unless the remote was used by then.
  const [start, setStart] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  if (first && first !== start && !moved) setStart(first);
  const [at, setAt] = useState(''); // the row with the focus
  const onFocus = useCallback((k: string, row: string) => { remember(k); setAt(row); if (k !== start) setMoved(true); }, [remember, start]);
  const here = Math.max(0, rows.findIndex((r) => r.title === at));
  // The rows next to the focus always have their cards. Those further on get them one row at a time while the remote rests, so that
  // a press finds them ready; the ones left far behind are cleared last.
  const [ready, setReady] = useState<string[]>([]);
  useEffect(() => {
    const want = [1, 2, 3, -1, -2, 0].map((n) => rows[here + n]?.title).filter((x): x is string => !!x);
    const next = want.find((x) => !ready.includes(x));
    if (!next && ready.length === want.length) return;
    return whenQuiet(() => startTransition(() => setReady(next ? [...ready, next] : want)));
  }, [rows, here, ready]);
  if (!rows.length) return <Note>{LOADING}</Note>;
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: d(40) }}>
      <Text style={[st.title, { height: d(HELLO), marginBottom: 0 }]}>{greeting()}</Text>
      {rows.map((r, i) => <Row key={r.title} title={r.title} items={r.items} near={Math.abs(i - here) <= 1 || ready.includes(r.title)} grab={rowGrab(grab ?? start, r.items)} onFocus={onFocus} />)}
    </ScrollView>
  );
}
/** Only the row that holds the button hears about it, so the others are not drawn again. */
const rowGrab = (key: string | null, items: CardItem[]) => (key && items.some((x) => x.key === key) ? key : null);

const LINE = 56;
/** Rows of a list are one pane: only its outer corners are large. */
const line = (first: boolean, last: boolean) => ({
  height: d(LINE), flexDirection: 'row', alignItems: 'center', gap: d(12), paddingHorizontal: d(10), marginBottom: d(2), backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 0,
  borderTopLeftRadius: d(first ? 22 : 7), borderTopRightRadius: d(first ? 22 : 7), borderBottomLeftRadius: d(last ? 22 : 7), borderBottomRightRadius: d(last ? 22 : 7),
}) as const;
const SongLine = memo(function SongLine({ t, i, last, play, grab }: { t: Track; i: number; last: boolean; play: (i: number) => void; grab?: boolean }) {
  const on = usePick((s) => s.current?.id === t.id);
  return (
    <Focusable label={`${t.title}, ${t.artist}`} onPress={() => play(i)} grab={grab} style={line(i === 0, last)} focused={{ backgroundColor: LIT }}>
      <Cover uri={t.art} size={42} radius={12} title={t.title} by={t.artist} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: on ? C.green : C.text, fontSize: d(15), fontWeight: '700' }}>{t.title}</Text>
        <Text numberOfLines={1} style={{ color: C.dim, fontSize: d(12) }}>{t.artist}</Text>
      </View>
      {t.ms > 0 && <Text style={{ color: C.dim, fontSize: d(12) }}>{fmt(t.ms / 1000)}</Text>}
    </Focusable>
  );
});
function SongList({ title, tracks, albums, empty, go, pick, extra }: { extra?: React.ReactNode; title: string; tracks: Track[]; albums?: Group[]; empty: string; go: Go; pick?: (i: number) => void }) {
  const play = useCallback((i: number) => { if (pick) pick(i); else peek().playList(tracks, i); }, [tracks, pick]);
  const cards = useMemo(() => groupCards(go, 'albums', albums || []), [albums, go]);
  const head = (
    <View>
      <Text numberOfLines={1} style={st.title}>{title}</Text>
      {tracks.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: d(10), marginBottom: d(10) }}>
          <Button grab main label="Play" icon="play" onPress={() => { if (peek().shuffle) peek().toggleShuffle(); play(0); }} />
          <Button label="Shuffle" icon="shuffle" onPress={() => { if (!peek().shuffle) peek().toggleShuffle(); play(Math.floor(Math.random() * tracks.length)); }} />
          {extra}
        </View>
      ) : <><Note>{empty}</Note>{!!extra && <View style={{ flexDirection: 'row' }}>{extra}</View>}</>}
    </View>
  );
  return (
    <FlatList data={tracks} keyExtractor={(t, i) => t.id + i} renderItem={({ item, index }) => <SongLine t={item} i={index} last={index === tracks.length - 1} play={play} />}
      ListHeaderComponent={head} ListFooterComponent={cards.length ? <View style={{ marginTop: d(16) }}><Row title="Albums" items={cards} grab={null} onFocus={noop} /></View> : undefined}
      initialNumToRender={8} maxToRenderPerBatch={4} windowSize={3} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: d(30) }} />
  );
}
const noop = () => {};

const UP_NEXT: Detail = { title: 'Up next', next: true, load: async () => ({ tracks: [] }) };
function UpNext({ go }: { go: Go }) {
  const queue = usePick((s) => s.queue), index = usePick((s) => s.index);
  const tracks = useMemo(() => queue.slice(index + 1), [queue, index]);
  const pick = useCallback((i: number) => { peek().playList(peek().queue, peek().index + 1 + i); go.player(); }, [go]);
  const [refresh, waiting] = useRefresh();
  return <SongList title="Up next" tracks={tracks} empty="No songs here." go={go} pick={pick} extra={index >= 0 && <Button label={waiting ? 'Finding songs…' : 'Refresh'} icon="refresh" onPress={refresh} />} />;
}
function DetailPage({ page, go }: { page: Detail; go: Go }) {
  const [res, setRes] = useState<{ tracks: Track[]; albums?: Group[] } | null>(null);
  const [err, setErr] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    page.load().then((r) => { if (live) { setRes(r); setErr(false); } }).catch(() => { if (live) setErr(true); });
    return () => { live = false; };
  }, [page, tries]);
  if (err) return <View><Text style={st.title}>{page.title}</Text><Note>Couldn’t load this. Check your connection.</Note><View style={{ flexDirection: 'row' }}><Button grab label="Try again" onPress={() => { setErr(false); setTries((n) => n + 1); }} /></View></View>;
  if (!res) return <View><Text style={st.title}>{page.title}</Text><Note>{LOADING}</Note></View>;
  return <SongList title={page.title} tracks={res.tracks} albums={res.albums} empty="No songs here." go={go} />;
}

function Liked({ go }: { go: Go }) {
  const liked = usePick((s) => s.favs);
  const favs = useMemo(() => [...liked].reverse(), [liked]);
  return <SongList title="Liked songs" tracks={favs} empty="Songs you like show up here." go={go} />;
}
function Playlists({ go }: { go: Go }) {
  const lists = usePlaylists();
  return (
    <FlatList data={lists} keyExtractor={(p) => p.id} ListHeaderComponent={<Text style={st.title}>Playlists</Text>} ListEmptyComponent={<Note>Playlists you make on your phone or computer show up here.</Note>}
      renderItem={({ item: p, index }) => (
        <Focusable grab={index === 0} label={p.name} onPress={() => go.open({ title: p.name, load: async () => ({ tracks: p.tracks }) })} style={line(index === 0, index === lists.length - 1)} focused={{ backgroundColor: LIT }}>
          <Cover uri={p.tracks[0]?.art} size={42} radius={12} title={p.name} />
          <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: d(15), fontWeight: '700' }}>{p.name}</Text>
          <Text style={{ color: C.dim, fontSize: d(12) }}>{p.tracks.length} {p.tracks.length === 1 ? 'song' : 'songs'}</Text>
        </Focusable>
      )} />
  );
}

/* ---------- Letters on screen: the system keyboard covers the page and is slow on cheap TVs ---------- */
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz1234567890'];
const KeyCap = memo(function KeyCap({ label, say, wide, grab, press }: { label: string; say?: string; wide?: number; grab?: boolean; press: (k: string) => void }) {
  return (
    <Focusable label={say || label} grab={grab} onPress={() => press(label)} style={{ width: d((wide || 1) * 38 + ((wide || 1) - 1) * 4), height: d(34), alignItems: 'center', justifyContent: 'center', backgroundColor: GLASS, borderRadius: d(12) }} focused={{ backgroundColor: C.text }}>
      {(on) => <Text style={{ color: on ? INK : C.text, fontSize: d(label.length > 1 ? 12 : 16), fontWeight: '700' }}>{label}</Text>}
    </Focusable>
  );
});
function Keys({ onChange, extra = [], active = true }: { onChange: (f: (v: string) => string) => void; extra?: string[]; active?: boolean }) {
  const press = useCallback((k: string) => onChange((v) => (k === 'Space' ? v + ' ' : k === 'Delete' ? v.slice(0, -1) : k === 'Clear' ? '' : v + k)), [onChange]);
  // a real keyboard types here too
  useKeys((k) => { if (!/^[a-z0-9 ]$|^backspace$/.test(k)) return false; press(k === ' ' ? 'Space' : k === 'backspace' ? 'Delete' : k); return true; }, active);
  return (
    <View style={{ width: d(6 * 38 + 5 * 4), flexDirection: 'row', flexWrap: 'wrap', gap: d(4) }}>
      {LETTERS.map((k, i) => <KeyCap key={k} label={k} grab={i === 0} press={press} />)}
      {extra.map((k) => <KeyCap key={k} label={k} wide={k.length > 5 ? 3 : k.length > 1 ? 2 : 1} press={press} />)}
      <KeyCap label="Space" wide={2} press={press} /><KeyCap label="Delete" wide={2} press={press} /><KeyCap label="Clear" wide={2} press={press} />
    </View>
  );
}

function Search({ go, active }: { go: Go; active: boolean }) {
  const [text, setText] = useState('');
  const [hints, setHints] = useState<string[]>([]);
  const [res, setRes] = useState<{ q: string; r: SearchAll | null; err?: boolean } | null>(null);
  const type = useCallback((f: (v: string) => string) => { setText(f); setRes(null); }, []);
  const q = text.trim();
  useEffect(() => {
    if (!q) return;
    let live = true;
    const t = setTimeout(() => { void suggest(q).then((l) => { if (live) setHints(l.slice(0, 8)); }).catch(() => {}); }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const asked = useRef('');
  const run = (x: string) => {
    asked.current = x;
    setRes({ q: x, r: null });
    const show = (r: SearchAll) => { if (asked.current === x) setRes({ q: x, r }); };
    searchAll(x).then((r) => { show(r); void follow(r, show).catch(() => {}); }).catch(() => { if (asked.current === x) setRes({ q: x, r: null, err: true }); });
  };
  // Speaking: the system asks for it in a window of its own, and the answer is shown here.
  const [talk, setTalk] = useState<Talk | null>(null);
  const chat = useRef<Conversation | null>(null);
  const speak = () => {
    asked.current = ''; setRes(null);
    if (chat.current && !chat.current.over()) return chat.current.talk();
    chat.current = converse(setTalk, () => {}, () => setTalk(null));
    void chat.current.start('talk');
  };
  const hangUp = () => { chat.current?.leave(); chat.current = null; setTalk(null); };
  useEffect(() => { if (!active) { chat.current?.leave(); chat.current = null; } }, [active]);
  useEffect(() => () => chat.current?.leave(), []);
  const told = !!talk && !res && !!(talk.me || talk.you), showing = !!res || told;
  useEffect(() => (showing ? pushBack(() => { asked.current = ''; setRes(null); hangUp(); }) : undefined), [showing]);
  const { grab, onFocus } = useFocusMemory(active);
  const rows = useMemo(() => {
    const r = res?.r;
    if (!r) return [];
    const songs = r.top.track ? [r.top.track, ...r.songs.filter((t) => t.id !== r.top.track!.id)] : r.songs;
    const artists = r.top.artist ? [r.top.artist, ...r.artists.filter((a) => a.id !== r.top.artist!.id)] : r.artists;
    return [
      { title: 'Songs', items: songs.slice(0, 20).map((t, i): CardItem => ({ key: `s|${t.id}|${i}`, title: t.title, sub: t.artist, art: t.art, by: t.artist, open: () => { peek().playRadio(t); } })) },
      { title: 'Artists', items: groupCards(go, 'ar', artists) },
      { title: 'Albums', items: groupCards(go, 'al', r.albums) },
    ].filter((x) => x.items.length);
  }, [res, go]);
  const words = [...new Set((q ? [q, ...hints] : []))].slice(0, 8);
  const found = useMemo(() => (talk?.songs ?? []).map((t): CardItem => ({ key: `v|${t.id}`, title: t.title, sub: t.artist, art: t.art, by: t.artist, open: () => chat.current?.choose(t) })), [talk?.songs]);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: d(10) }}>
        <View style={[st.box, { flex: 1 }]}><Icon name="search" size={d(18)} color={C.dim} /><Text numberOfLines={1} style={{ flex: 1, color: q || showing ? C.text : C.faint, fontSize: d(18), fontWeight: '600' }}>{res ? res.q : (told && talk!.you) || text || 'What do you want to play?'}</Text></View>
        {HEARS && <View style={{ paddingTop: d(3) }}><Button label="Speak" icon="mic" onPress={speak} /></View>}
      </View>
      {told ? (
        <View style={{ flex: 1 }}>
          <Text numberOfLines={3} style={{ color: C.text, fontSize: d(20), lineHeight: d(27), fontFamily: F.display, paddingHorizontal: d(8), marginBottom: d(14) }}>{talk!.phase === 'thinking' ? 'One moment' : talk!.me}</Text>
          {!!found.length && talk!.phase !== 'thinking' && <Row title="Songs" items={found} grab={rowGrab(grab ?? found[0].key, found)} onFocus={onFocus} />}
        </View>
      ) : showing ? (
        rows.length ? (
          <FlatList data={rows} extraData={grab} keyExtractor={(r) => r.title} getItemLayout={(_, index) => ({ length: d(ROW), offset: d(ROW) * index, index })}
            renderItem={({ item }) => <Row title={item.title} items={item.items} grab={rowGrab(grab ?? rows[0].items[0].key, item.items)} onFocus={onFocus} />} showsVerticalScrollIndicator={false} />
        ) : <Note>{res!.err ? 'Couldn’t search. Check your connection.' : res!.r ? 'Nothing found. Press Back and try other words.' : 'Searching…'}</Note>
      ) : (
        <View style={{ flexDirection: 'row', gap: d(28) }}>
          <Keys onChange={type} active={active} />
          <View style={{ flex: 1, gap: d(2) }}>
            {words.map((w) => (
              <Focusable key={w} label={`Search ${w}`} onPress={() => run(w)} style={{ height: d(40), justifyContent: 'center', paddingHorizontal: d(16), borderRadius: d(20), backgroundColor: 'rgba(255,255,255,0.05)' }} focused={{ backgroundColor: LIT }}>
                <Text numberOfLines={1} style={{ color: C.text, fontSize: d(16), fontWeight: '600' }}>{w}</Text>
              </Focusable>
            ))}
            {!words.length && <Note>{HEARS ? 'Pick letters on the left, or press Speak and say a song.' : 'Pick letters on the left, then choose a suggestion here.'}</Note>}
          </View>
        </View>
      )}
    </View>
  );
}

function Account({ go }: { go: Go }) {
  const { auth } = useAuth();
  const { devices } = useConnect();
  const [msg, setMsg] = useState(''), [bug, setBug] = useState(false), [asked, setAsked] = useState(false);
  const videos = useVideosOn(), look = useLook();
  const rows: [string, IconName, string, () => void][] = [
    ['Your tastes', 'options-outline', 'Change', go.tastes],
    ['Videos', 'videocam-outline', videos ? 'On' : 'Off', () => setVideosOn(!videos)],
    ['Lyrics animation', 'text-outline', LOOKS[look].name, () => setLook(LOOK_KEYS[(LOOK_KEYS.indexOf(look) + 1) % LOOK_KEYS.length])],
    ['Check for updates', 'cloud-download-outline', appVersion, () => { setMsg('Checking…'); void checkNow().then(setMsg); }],
    ['Report a bug', 'flag-outline', '', () => { setAsked(true); setBug(!bug); }],
    ['Sign out', 'log-out-outline', '', () => { void signOut(); }],
  ];
  const send = (a: string) => { setBug(false); setMsg('Sending…'); void sendReport(a, `Reported on the TV: ${a}`).then((how) => setMsg(how === 'sent' ? 'Thanks! Your report has been sent.' : how === 'later' ? 'No connection. Your report will be sent later.' : 'That’s a lot of reports for one day. Try again tomorrow.')); };
  const small = { color: C.dim, fontSize: d(13), lineHeight: d(19) };
  return (
    <View style={{ flex: 1 }}>
      <Text style={st.title}>Settings</Text>
      <View style={{ flex: 1, flexDirection: 'row', gap: d(22) }}>
        <View style={{ width: d(350) }}>
          {rows.map(([label, icon, value, act], i) => (
            <Focusable key={label} grab={!bug && i === (asked ? 4 : 0)} label={value ? `${label}: ${value}` : label} onPress={act} style={line(i === 0, i === rows.length - 1)} focused={{ backgroundColor: LIT }}>
              <Icon name={icon} size={d(20)} color={C.amber} />
              <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: d(15), fontWeight: '700' }}>{label}</Text>
              <Text style={{ color: C.dim, fontSize: d(13) }}>{value}</Text>
            </Focusable>
          ))}
          {!!msg && <Text style={{ color: C.amber, fontSize: d(14), marginTop: d(10), paddingHorizontal: d(10) }}>{msg}</Text>}
        </View>
        <View style={{ flex: 1, gap: d(12) }}>
          {bug ? (
            <View style={[st.pane, st.words]}>
              <Text style={{ color: C.text, fontSize: d(18), fontFamily: F.displayB }}>What doesn’t work?</Text>
              <Text style={small}>What the TV did last goes along, including the songs you played. To write more, use “Report a bug” on your phone.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d(8), marginTop: d(6) }}>{AREAS.filter((a) => a !== 'Downloads').map((a, i) => <Button key={a} grab={i === 0} label={a} onPress={() => send(a)} />)}</View>
            </View>
          ) : (
            <>
              <View style={[st.pane, st.words]}>
                <Text numberOfLines={1} style={{ color: C.text, fontSize: d(18), fontFamily: F.displayB }}>{userLabel(auth?.user)}</Text>
                <Text style={small}>{devices.length ? `Also signed in: ${devices.map((x) => x.name).join(', ')}. Open the devices list there to control this TV.` : 'Sign in with the same account on your phone to use it as the remote: pick songs there and play them on this TV.'}</Text>
              </View>
              <View style={[st.pane, st.words]}>
                <Text style={small}>On the remote: red likes the song, green opens the lyrics, {videos ? 'yellow the video, ' : ''}blue search. Channel up and down change the song.</Text>
                <Text style={small}>On a keyboard: Space plays, Ctrl ◀ ▶ changes the song, F likes, L lyrics, {videos ? 'V video, ' : ''}Q queue, / search.</Text>
              </View>
              <View style={{ flex: 1 }} />
              <Text style={{ color: C.dim, fontSize: d(10), lineHeight: d(14) }}>{DISCLAIMER.map(([, text]) => text).join(' ')}</Text>
            </>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><Signature /><Text style={{ color: C.faint, fontSize: d(11) }}>{updateLabel()}</Text></View>
        </View>
      </View>
    </View>
  );
}

function Tastes({ initial, onDone, onBack }: { initial: Prefs | null; onDone: (p: Prefs) => void; /** leaves without a change */ onBack?: () => void }) {
  const back = useRef(onBack), can = !!onBack;
  useEffect(() => { back.current = onBack; });
  useEffect(() => (can ? pushBack(() => back.current?.()) : undefined), [can]);
  const [p, setP] = useState(initial || NO_PREFS);
  const flip = (k: 'languages' | 'genres', v: string) => setP((x) => ({ ...x, [k]: x[k].includes(v) ? x[k].filter((y) => y !== v) : [...x[k], v] }));
  const group = (title: string, k: 'languages' | 'genres', all: string[]) => (
    <>
      <Text style={st.rowTitle}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: d(8), marginBottom: d(8) }}>
        {all.map((v, i) => <Button key={v} label={v} on={p[k].includes(v)} grab={k === 'languages' && i === 0} onPress={() => flip(k, v)} />)}
      </View>
    </>
  );
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingHorizontal: d(48), paddingVertical: d(27), justifyContent: 'center' }}>
      <Evening />
      <Text style={st.title}>What do you like to listen to?</Text>
      {group('Languages', 'languages', LANGUAGES)}
      {group('Genres & moods', 'genres', GENRES)}
      <View style={{ flexDirection: 'row', gap: d(10), marginTop: d(12) }}><Button main label="Save" icon="checkmark" onPress={() => onDone(p)} />{can && <Button label="Cancel" onPress={() => back.current?.()} />}</View>
    </View>
  );
}

/* ---------- Now playing ---------- */
const STEP = 10;
const jump = (by: number) => { if (peek().duration > 0) peek().seek(Math.max(0, Math.min(peek().duration - 1, shown.get() + by))); };
/** The same wave as in the other players, as one picture that is shown twice: dim, and bright as far as the song has come. */
const WAVE = require('../assets/wave.png');
function Wave({ pct, small }: { pct: number; small?: boolean }) {
  const [w, setW] = useState(0);
  const h = d(small ? 24 : 44), at = Math.round(w * pct), picture = { position: 'absolute', left: 0, top: 0, width: w, height: h } as const;
  return (
    <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={{ height: h }}>
      {w > 0 && <>
        <Image source={WAVE} resizeMode="stretch" fadeDuration={0} style={[picture, { opacity: 0.3 }]} />
        <View style={{ position: 'absolute', left: 0, top: 0, height: h, width: at, overflow: 'hidden' }}><Image source={WAVE} resizeMode="stretch" fadeDuration={0} style={picture} /></View>
        <View style={{ position: 'absolute', left: at - d(2), top: d(2), width: d(small ? 3 : 4), height: h - d(4), borderRadius: d(2), backgroundColor: C.text }} />
      </>}
    </View>
  );
}
function Progress({ small }: { small?: boolean }) {
  const pos = useAt(Math.floor), dur = usePick((s) => Math.floor(s.duration || 0));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(12) }}>
      <Text style={st.time}>{fmt(pos)}</Text>
      <View style={{ flex: 1 }}><Wave small={small} pct={dur ? Math.min(1, pos / dur) : 0} /></View>
      <Text style={[st.time, { textAlign: 'right' }]}>{fmt(dur)}</Text>
    </View>
  );
}
/** The bar runs across the whole page, so left and right have nowhere else to go while it has the focus. */
function SeekBar() {
  const [on, setOn] = useState(false);
  useRemote((k) => {
    // Play is right below its middle; Android finds it by itself
    if (k === 'down' && Platform.OS === 'web') { document.getElementById(PLAY)?.focus(); return true; }
    if (k !== 'left' && k !== 'right') return false;
    jump(k === 'left' ? -STEP : STEP);
    return true;
  }, on);
  return <Focusable label="Seek" onFocus={() => setOn(true)} onBlur={() => setOn(false)} onPress={() => peek().togglePlay()} style={{ paddingHorizontal: d(8), height: d(52), justifyContent: 'center', borderRadius: d(16) }}><Progress /></Focusable>;
}
/** A few lines next to the cover. OK opens them all. */
function Lines({ onOpen }: { onOpen: () => void }) {
  const { data, failed, lines, active, scripts, script } = useLyrics();
  const tongue = useTongue();
  const [mine, setMine] = useState<string[]>([]);
  useEffect(() => { void localDoc<Prefs>('prefs').then((p) => setMine(p?.languages ?? [])); }, []);
  // off, English, and the languages they listen in
  const tongues = ['', ...new Set(['English', ...mine, ...(tongue ? [tongue] : [])])].filter((x) => !x || x in TONGUES);
  if (data === undefined) return failed ? <Text style={{ color: C.faint, fontSize: d(15) }}>Couldn’t load the lyrics. Trying again…</Text> : null;
  if (!data) return <Text style={{ color: C.faint, fontSize: d(15) }}>No lyrics found for this song.</Text>;
  if (!lines.length) return <View style={{ flexDirection: 'row' }}><Button label="Read the lyrics" icon="reader-outline" onPress={onOpen} /></View>;
  const at = Math.max(0, active);
  return (
    <View style={{ gap: d(6) }}>
      <Focusable label="Open the lyrics" onPress={onOpen} style={{ gap: d(6), paddingHorizontal: d(10), paddingVertical: d(6), marginLeft: d(-12), borderRadius: d(20) }} focused={{ backgroundColor: 'rgba(255,255,255,0.12)' }}>
      {[-1, 0, 1, 2].map((k) => {
        const l = lines[at + k];
        const on = at + k === active;
        return <Text key={k} numberOfLines={2} style={{ color: on ? C.text : 'rgba(247,241,255,0.5)', fontSize: d(on ? 23 : 18), fontFamily: F.displayB }}>{l ? l.text || '♪' : ' '}</Text>;
      })}
      </Focusable>
      <View style={{ flexDirection: 'row', gap: d(10), marginTop: d(4) }}>
        {scripts.length > 1 && <Button label={SCRIPT_NAMES[script]} icon="text-outline" onPress={() => { const n = scripts[(scripts.indexOf(script) + 1) % scripts.length]; setLetters(n === scripts[0] ? null : n); }} />}
        <Button label={tongue ? `Translation: ${TONGUES[tongue]}` : 'Translate'} icon="language-outline" onPress={() => setTongue(tongues[(tongues.indexOf(tongue) + 1) % tongues.length])} />
      </View>
    </View>
  );
}
const LyricRow = memo(function LyricRow({ i, text, meaning, weights, on, picked, start, span, pace, words, ends, put }: { i: number; text: string; meaning?: string; weights: Weights; on: boolean; picked: boolean; start: number; span: number; pace: number; words?: number[]; ends?: number; put: (i: number, y: number, h: number) => void }) {
  return (
    <View onLayout={(e) => put(i, e.nativeEvent.layout.y, e.nativeEvent.layout.height)} style={{ flexDirection: 'row', paddingHorizontal: d(12), paddingVertical: d(7), borderRadius: d(20), borderWidth: d(2), borderColor: picked ? C.text : 'transparent', backgroundColor: picked ? LIT : 'transparent' }}>
      <SungLine text={text} meaning={meaning} weights={weights} on={on} start={start} span={span} pace={pace} words={words} ends={ends} size={d(25)} line={d(33)} rest={picked ? 1 : undefined} />
    </View>
  );
});
/**
 * All the lyrics. Up and down pick a line, OK plays from it; left alone, the page follows the song. One button fills the page, so the
 * remote never leaves it, and the lines are moved as one picture by the system, which stays smooth on a slow TV.
 */
const NO_WEIGHTS: Weights = [], AROUND = 7;
function LyricsPage({ onClose }: { onClose: () => void }) {
  const { data, failed, lines, active, offset, written } = useLyrics();
  const { to, weights, meaning, state, same } = useMeaning(written);
  const title = usePick((s) => s.current?.title), playing = usePick((s) => s.playing);
  const timed = lines.length > 0, pace = useMemo(() => paceOf(lines), [lines]);
  const rows = useMemo(() => (timed ? lines.map((l) => l.text) : (data?.plain || '').split('\n')), [timed, lines, data]);
  const [picked, setPicked] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  const [laid, setLaid] = useState(0); // the lines report their places after they are drawn
  const [y] = useState(() => new Animated.Value(0));
  /** Only the lines around the one that is sung are there; `top` is the room of those above them. */
  const [part, setPart] = useState<{ rows: string[]; from: number; top: number } | null>(null);
  const from = part?.rows === rows ? part.from : 0;
  const places = useRef<{ y: number; h: number }[]>([]), moved = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => { const drop = pushBack(() => close.current()); return () => { clearTimeout(timer.current); drop(); }; }, []);
  useEffect(() => { moved.current = false; }, [rows]);
  const put = useCallback((i: number, top: number, h: number) => { places.current[i] = { y: top, h }; setLaid((n) => n + 1); }, []);
  const at = Math.min(rows.length - 1, picked ?? Math.max(0, active));
  useEffect(() => {
    const p = places.current[at];
    if (!p || !room) return;
    const first = Math.max(0, at - AROUND), above = places.current[first];
    if (above && Math.abs(first - from) > (first < from ? 0 : 2)) setPart({ rows, from: first, top: above.y });
    const to = room * 0.42 - p.y - p.h / 2;
    if (!moved.current) { moved.current = true; y.setValue(to); return; }
    const go = Animated.timing(y, { toValue: to, duration: picked === null ? 600 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    go.start();
  }, [at, room, laid, picked, y, rows, from]);
  const letGo = (ms: number) => { clearTimeout(timer.current); if (timed) timer.current = setTimeout(() => setPicked(null), ms); };
  useRemote((k) => {
    if (k === 'up' || k === 'down') { setPicked(Math.max(0, Math.min(rows.length - 1, at + (k === 'up' ? -1 : 1)))); letGo(12_000); return true; }
    if (k === 'left' || k === 'right') { jump(k === 'left' ? -STEP : STEP); return true; }
    return false;
  });
  const ok = () => {
    if (!timed || picked === null) { peek().togglePlay(); return; }
    peek().seek(Math.max(0, lines[picked].t - offset));
    if (!peek().playing) peek().togglePlay();
    letGo(1500); // by then the song is there
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(16), marginBottom: d(10) }}>
        <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: d(18), fontFamily: F.displayB }}>{title}</Text>
        {timed && !!to && (state === 'loading' || state === 'failed' || same) && <Text style={{ color: C.amber, fontSize: d(12) }}>{state === 'loading' ? 'Translating…' : same ? `Already in ${TONGUES[to]}` : 'No translation right now'}</Text>}
        <Text style={{ color: C.dim, fontSize: d(12) }}>{timed ? `▲ ▼ pick a line   OK ${picked === null ? (playing ? 'pauses' : 'plays') : 'plays from it'}` : '▲ ▼ scroll'}   ◀ ▶ skip {STEP} seconds   Back closes</Text>
      </View>
      <Focusable grab label="Lyrics" onPress={ok} style={{ flex: 1, borderWidth: 0 }}>
        <View onLayout={(e) => setRoom(e.nativeEvent.layout.height)} style={{ flex: 1, overflow: 'hidden' }}>
          {data === undefined ? <Note>{failed ? 'Couldn’t load the lyrics. Trying again…' : LOADING}</Note> : !data ? <Note>No lyrics found for this song.</Note> : (
            <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: [{ translateY: y }] }}>
              {from > 0 && <View style={{ height: part!.top }} />}
              {rows.map((text, i) => i >= from && i <= at + AROUND + 3 && <LyricRow key={i} i={i} text={text} meaning={timed ? meaning?.[i] : undefined} weights={(timed && weights[i]) || NO_WEIGHTS} on={timed && i === active} picked={i === picked} start={timed ? lines[i].t - offset : 0} span={timed ? (lines[i + 1]?.t ?? lines[i].t + 6) - lines[i].t : 0} pace={pace} words={timed ? lines[i].words : undefined} ends={timed ? lines[i].ends : undefined} put={put} />)}
            </Animated.View>
          )}
        </View>
      </Focusable>
      <Progress small />
    </View>
  );
}
/** An icon by itself, as in the other players; coral while it is switched on. The remote's focus fills it in. */
function RoundBtn({ icon, label, onPress, on: active, quiet, one }: { icon: IconName; label: string; onPress: () => void; on?: boolean; /** not one of the main ones */ quiet?: boolean; one?: boolean }) {
  return (
    <Focusable label={label} onPress={onPress} style={{ width: d(48), height: d(48), borderRadius: d(24), alignItems: 'center', justifyContent: 'center' }} focused={{ backgroundColor: C.text }}>
      {(on) => {
        const color = active ? (on ? '#D93F2E' : C.green) : on ? INK : quiet ? C.dim : C.text;
        return <>
          <Icon name={icon} size={d(quiet ? 22 : 28)} color={color} />
          {one && <Text style={{ position: 'absolute', right: d(7), top: d(5), color, fontSize: d(10), fontWeight: '900' }}>1</Text>}
        </>;
      }}
    </Focusable>
  );
}
const PLAY = 'tv-play';
/** The same button as in the other players. It keeps its colour under the focus, and grows instead. */
function PlayBtn({ grab }: { grab: boolean }) {
  const playing = usePick((s) => s.playing), slow = useLong(usePick((s) => s.busy));
  return (
    <Focusable id={PLAY} label={playing ? 'Pause' : 'Play'} onPress={() => peek().togglePlay()} grab={grab} focused={{ transform: [{ scale: 1.12 }] }}
      style={{ width: d(62), height: d(62), borderRadius: d(25), borderWidth: d(3), alignItems: 'center', justifyContent: 'center', backgroundColor: C.green }}>
      {slow ? <Icon name="ellipsis-horizontal" size={d(26)} color={INK} /> : <Icon name={playing ? 'pause' : 'play'} size={d(29)} color="#1A0F14" style={playing ? undefined : { marginLeft: d(3) }} />}
    </Focusable>
  );
}
/** Shown while the song on screen is playing on another device. */
function PlayHere() {
  const { remote, playHere } = useConnect();
  if (!remote) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(12), marginBottom: d(16) }}>
      <Text numberOfLines={1} style={{ color: C.mint, fontSize: d(15), fontWeight: '700', flexShrink: 1 }}>{remote.state?.playing ? 'Playing' : 'Paused'} on {remote.name}</Text>
      <Focusable label="Play on this TV" onPress={playHere} style={{ backgroundColor: GLASS, borderColor: EDGE, borderRadius: d(20), paddingHorizontal: d(16), paddingVertical: d(8) }} focused={{ backgroundColor: LIT }}>
        <Text style={{ color: C.text, fontSize: d(14), fontWeight: '700' }}>Play on this TV</Text>
      </Focusable>
    </View>
  );
}
/** A remote cannot send anything to anyone, but a phone can: it opens the song from this code. */
function ShareCode({ t, onClose }: { t: Track; onClose: () => void }) {
  const rows = useMemo(() => rowsOf(songLink(t, true)), [t]);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => pushBack(() => close.current()), []);
  const cell = Math.floor(d(250) / rows.size), side = cell * rows.size;
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: d(44) }}>
      <View accessibilityLabel="Code to scan with a phone" style={{ padding: cell * 4, borderRadius: d(20), backgroundColor: '#fff' }}>
        <View style={{ width: side, height: side }}>
          {rows.bars.map(([x, y, w]) => <View key={x + '-' + y} style={{ position: 'absolute', left: x * cell, top: y * cell, width: w * cell, height: cell, backgroundColor: '#15101E' }} />)}
        </View>
      </View>
      <View style={{ width: d(330) }}>
        <Text style={{ color: C.amber, fontSize: d(14), fontWeight: '800' }}>Share this song</Text>
        <Text numberOfLines={2} style={{ color: C.text, fontSize: d(28), lineHeight: d(34), fontFamily: F.display, marginTop: d(6) }}>{t.title}</Text>
        <Text numberOfLines={1} style={{ color: C.dim, fontSize: d(16), marginTop: d(2) }}>{t.artist}</Text>
        <Text style={{ color: C.text, fontSize: d(15), lineHeight: d(22), marginTop: d(18), marginBottom: d(22) }}>Point your phone’s camera at the code. The song opens on your phone, and you can send it on from there.</Text>
        <View style={{ flexDirection: 'row' }}><Button grab label="Done" icon="checkmark" onPress={onClose} /></View>
      </View>
    </View>
  );
}
/** The song's colours behind the page, out to the edges of the screen: its cover, small and blurred once, or else two colours of its own. */
const Backdrop = memo(function Backdrop({ t }: { t: Track }) {
  return (
    <View pointerEvents="none" renderToHardwareTextureAndroid style={{ position: 'absolute', top: -d(27), bottom: -d(27), left: -d(40), right: -d(40), backgroundColor: C.bg, overflow: 'hidden' }}>
      {t.art ? <Image source={{ uri: artAt(t.art, 120) }} blurRadius={Platform.OS === 'web' ? d(40) : 12} resizeMode="cover" fadeDuration={0} style={{ position: 'absolute', left: -d(60), right: -d(60), top: -d(60), bottom: -d(60), opacity: 0.6 }} />
        : <LinearGradient colors={softPair(t.title, 0.6)} style={StyleSheet.absoluteFill} />}
      <LinearGradient colors={['rgba(24,8,30,0.3)', 'rgba(24,8,30,0.8)']} style={StyleSheet.absoluteFill} />
    </View>
  );
});
function Player({ go, active, lyrics, setLyrics }: { go: Go; active: boolean; lyrics: boolean; setLyrics: (on: boolean) => void }) {
  const t = usePick((s) => s.current), hasVideo = usePick((s) => s.hasVideo);
  const liked = useLiked(t ?? NOTHING), shuffle = usePick((s) => s.shuffle), repeat = usePick((s) => s.repeat);
  const video = useVideoOpen();
  const [code, setCode] = useState<Track | null>(null); // the song whose code is shown
  if (!t) return <Note>Nothing is playing. Press Back and pick a song.</Note>;
  if (video) return <Video />;
  if (lyrics) return <><Backdrop t={t} /><LyricsPage key={t.id} onClose={() => setLyrics(false)} /></>;
  if (code) return <><Backdrop t={code} /><ShareCode t={code} onClose={() => setCode(null)} /></>;
  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }}>
      <Backdrop t={t} />
      <View style={{ flexDirection: 'row', gap: d(32), flex: 1, alignItems: 'center' }}>
        <Cover key={t.id} uri={t.art} size={256} radius={36} title={t.title} by={t.artist} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: d(32), lineHeight: d(38), fontFamily: F.display }}>{t.title}</Text>
          <Text numberOfLines={1} style={{ color: C.dim, fontSize: d(17), marginTop: d(4), marginBottom: d(22) }}>{t.artist}</Text>
          <PlayHere />
          <Lines onOpen={() => setLyrics(true)} />
        </View>
      </View>
      <View style={[st.pane, { borderRadius: d(38), paddingHorizontal: d(18), paddingTop: d(4), paddingBottom: d(8), marginHorizontal: d(-8) }]}>
      <SeekBar />
      {/* as on the computer's player bar: what belongs to the song on the left, what opens something on the right, Play in the very middle */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(14), marginTop: d(9) }}>
        <View style={st.side}>
          <RoundBtn quiet icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Unlike' : 'Like'} on={liked} onPress={() => peek().toggleFav(t)} />
          <RoundBtn quiet icon="reader-outline" label="Lyrics" onPress={() => setLyrics(true)} />
        </View>
        <RoundBtn quiet icon="shuffle" label="Shuffle" on={shuffle} onPress={() => peek().toggleShuffle()} />
        <RoundBtn icon="play-skip-back" label="Previous" onPress={() => peek().prev()} />
        <PlayBtn grab={active} />
        <RoundBtn icon="play-skip-forward" label="Next" onPress={() => peek().next()} />
        <RoundBtn quiet icon="repeat" label={repeat === 'one' ? 'Repeat one song' : 'Repeat'} on={repeat !== 'off'} one={repeat === 'one'} onPress={() => peek().cycleRepeat()} />
        <View style={[st.side, { justifyContent: 'flex-end' }]}>
          {hasVideo && <RoundBtn quiet icon="videocam-outline" label="Video" onPress={() => peek().showVideo(!peek().videoOn)} />}
          <RoundBtn quiet icon="share-outline" label="Share" onPress={() => setCode(t)} />
          <RoundBtn quiet icon="list" label="Queue" onPress={() => go.open(UP_NEXT)} />
        </View>
      </View>
      </View>
    </View>
  );
}
/** The video fills the screen. It is drawn above everything else (see YouTubeHost), so it makes room at the bottom for the song's
 * name and progress, for a few seconds after the remote is used. */
function Video() {
  const t = usePick((s) => s.current), playing = usePick((s) => s.playing);
  const ready = useVideoReady();
  const [bar, setBar] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rest = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(() => setBar(false), 4000); }, []);
  const wake = () => { setBar(true); rest(); };
  useEffect(() => { rest(); const drop = pushBack(() => setVideoOpen(false)); return () => { clearTimeout(timer.current); drop(); setVideoRect(null); }; }, [rest]);
  const small = bar || !playing;
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!box.w) return;
    const h = small ? box.h - d(84) : box.h, w = Math.min(box.w, (h * 16) / 9), ph = (w * 9) / 16;
    setVideoRect({ x: Math.round((box.w - w) / 2), y: Math.round((h - ph) / 2), w: Math.round(w), h: Math.round(ph) });
  }, [box, small]);
  useRemote((k) => { wake(); if (k === 'left' || k === 'right') jump(k === 'left' ? -STEP : STEP); return k === 'left' || k === 'right' || k === 'up' || k === 'down'; });
  return (
    <View onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]}>
      <Focusable grab label={playing ? 'Pause' : 'Play'} onPress={() => { wake(); peek().togglePlay(); }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: d(84), alignItems: 'center', justifyContent: 'center', borderWidth: 0 }}>
        {!ready && !!t && <><Cover uri={t.art} size={200} title={t.title} by={t.artist} /><Text style={{ color: C.dim, fontSize: d(14), marginTop: d(12) }}>{playing ? 'Loading the video…' : 'Paused'}</Text></>}
      </Focusable>
      <View style={{ position: 'absolute', left: d(48), right: d(48), bottom: d(18), height: d(58), justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: d(16), fontWeight: '700' }}>{t?.title} · {t?.artist}</Text>
          <Text style={{ color: C.dim, fontSize: d(12) }}>OK pauses   ◀ ▶ skip {STEP} seconds   Back closes</Text>
        </View>
        <Progress small />
      </View>
    </View>
  );
}

/* ---------- Frame ---------- */
const TABS: [Tab, string, IconName][] = [['home', 'Home', 'home-outline'], ['search', 'Search', 'search'], ['liked', 'Liked', 'heart-outline'], ['playlists', 'Playlists', 'albums-outline'], ['account', 'Settings', 'settings-outline']];
const Rail = memo(function Rail({ tab, setTab, player }: { tab: Tab; setTab: (t: Tab) => void; player: () => void }) {
  const t = usePick((s) => s.current), playing = usePick((s) => s.playing);
  return (
    <View style={[st.pane, { width: d(100), alignItems: 'center', gap: d(3), borderRadius: d(34), paddingVertical: d(14), marginLeft: d(-8) }]}>
      <AppMark size={d(36)} style={{ marginBottom: d(8) }} />
      {TABS.map(([k, label, icon]) => (
        <Focusable key={k} label={label} onPress={() => setTab(k)} style={st.tab} focused={{ backgroundColor: LIT }}>
          <View style={[st.dot, tab === k && { backgroundColor: C.amber }]}><Icon name={icon} size={d(19)} color={tab === k ? C.onAmber : C.dim} /></View>
          <Text style={{ color: tab === k ? C.text : C.dim, fontSize: d(11), fontWeight: '700' }}>{label}</Text>
        </Focusable>
      ))}
      <View style={{ flex: 1 }} />
      {!!t && (
        <Focusable label={`Now playing: ${t.title}`} onPress={player} style={{ width: d(84), padding: d(4), alignItems: 'center', borderRadius: d(22) }} focused={{ backgroundColor: LIT }}>
          <Cover key={t.id} uri={t.art} size={56} radius={16} title={t.title} by={t.artist} />
          <Text numberOfLines={1} style={{ color: playing ? C.green : C.dim, fontSize: d(10), fontWeight: '700', marginTop: d(4) }}>{playing ? 'Playing' : 'Paused'}</Text>
        </Focusable>
      )}
    </View>
  );
});
const Message = () => {
  const m = usePick((s) => s.message);
  if (!m) return null;
  return <Text numberOfLines={2} style={{ position: 'absolute', bottom: d(24), alignSelf: 'center', maxWidth: d(600), backgroundColor: C.cardHover, color: C.text, fontSize: d(14), fontWeight: '600', paddingHorizontal: d(18), paddingVertical: d(10), borderRadius: d(20), overflow: 'hidden' }}>{m}</Text>;
};

type Layer = { id: number; page: Detail } | { id: number; player: true };
function Frame() {
  const [prefs, setPrefs] = useState<Prefs | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  useEffect(() => { void showPrefs(setPrefs); }, []);
  useEffect(() => listenToRemote(), []);
  const [tab, setTabState] = useState<Tab>('home');
  const [layers, setLayers] = useState<Layer[]>([]);
  const ids = useRef(0), drops = useRef<(() => void)[]>([]), now = useRef<Tab>('home');
  const add = useCallback((l: { page: Detail } | { player: true }) => {
    const id = ++ids.current;
    drops.current.push(pushBack(() => { drops.current.pop(); setLayers((x) => x.filter((y) => y.id !== id)); }));
    setLayers((x) => [...x, { ...l, id }]);
  }, []);
  // Back goes to Home first, wherever you are, and leaves the app from there
  const setTab = useCallback((t: Tab) => {
    if (now.current === 'home' && t !== 'home') pushBack(() => { now.current = 'home'; setTabState('home'); });
    now.current = t; setTabState(t);
  }, []);
  /** Closes the pages on top, for the keys that jump somewhere else. */
  const leave = () => { setVideoOpen(false); setLyrics(false); [...drops.current].reverse().forEach((f) => f()); drops.current = []; setLayers([]); };
  // a browser needs a moment to take the closed pages out of its history
  const later = (t: Tab) => { if (Platform.OS === 'web' && layers.length) setTimeout(() => setTab(t), 150); else setTab(t); };
  const player = useCallback(() => add({ player: true }), [add]);
  const go = useMemo<Go>(() => ({ open: (page) => add({ page }), player, tastes: () => setEditing(true) }), [add, player]);
  // A song that was picked opens the player, unless it is already open.
  const queue = usePick((s) => s.queue), index = usePick((s) => s.index), resolving = usePick((s) => s.resolving);
  const top = layers[layers.length - 1];
  const picked = useRef<Track[] | null>(null);
  useEffect(() => {
    if (!resolving || index < 0 || picked.current === queue) return;
    const before = picked.current;
    picked.current = queue;
    // songs added to the end by themselves are the same list, only longer
    if (before && before[index]?.id === queue[index]?.id && before[0]?.id === queue[0]?.id) return;
    if (!top || !('player' in top)) player();
  }, [resolving, queue, index, top, player]);
  const [lyrics, setLyrics] = useState(false);
  const inPlayer = !!top && 'player' in top;
  useEffect(() => { if (!inPlayer) setLyrics(false); }, [inPlayer]);
  const act = (a: ReturnType<typeof actFor>): boolean => {
    if (!a || !prefs || editing) return false;
    if (a === 'louder' || a === 'quieter' || a === 'forward5' || a === 'back5') return false; // plain arrows move around
    if (playerAct(a, peek())) return true;
    if (a === 'lyrics' || a === 'video') {
      if (!peek().current || (a === 'video' && !peek().hasVideo)) return true;
      if (!inPlayer) player();
      if (a === 'video') { setLyrics(false); peek().showVideo(!peek().videoOn); } else { setVideoOpen(false); setLyrics(!lyrics); }
    } else if (a === 'queue') go.open(UP_NEXT);
    else if (a === 'help') { leave(); later('account'); }
    else if (a === 'home' || a === 'search' || a === 'liked' || a === 'playlists') { leave(); later(a); }
    else return false;
    return true;
  };
  useKeys((key) => act(actFor(key)));
  useRemote((k) => {
    if (k === 'red') return act('like');
    if (k === 'green') return act('lyrics');
    if (k === 'yellow') return act('video');
    if (k === 'blue') return act('search');
    if (k === 'forward' || k === 'rewind') return act(k === 'forward' ? 'forward' : 'back');
    if (k === 'info') { if (peek().current && !inPlayer) player(); return true; }
    if (k === 'playPause') peek().togglePlay();
    else if (k === 'play') { if (!peek().playing) peek().togglePlay(); }
    else if (k === 'pause') { if (peek().playing) peek().togglePlay(); }
    else if (k === 'next') peek().next();
    else if (k === 'previous') peek().prev();
    else return false;
    return true;
  });
  if (prefs === undefined) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (prefs === null || editing) return <Tastes initial={prefs} onDone={(p) => { setPrefs(p); savePrefs(p); setEditing(false); }} onBack={prefs ? () => setEditing(false) : undefined} />;
  const base = !top;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {!inPlayer && <Evening />}
      {/* the page underneath stays as it was, hidden, so Back returns to the same spot */}
      <View style={[st.screen, { flexDirection: 'row', gap: d(20) }, !base && st.hidden]}>
        <Rail tab={tab} setTab={setTab} player={player} />
        <View key={tab} style={{ flex: 1, minWidth: 0 }}>
          {tab === 'home' ? <Home prefs={prefs} active={base} /> : tab === 'search' ? <Search go={go} active={base} /> : tab === 'liked' ? <Liked go={go} /> : tab === 'playlists' ? <Playlists go={go} /> : <Account go={go} />}
        </View>
      </View>
      {layers.map((l, i) => (
        <View key={l.id} style={[st.screen, i < layers.length - 1 && st.hidden]}>
          {'page' in l ? (l.page.next ? <UpNext go={go} /> : <DetailPage page={l.page} go={go} />) : <Player go={go} active={i === layers.length - 1} lyrics={lyrics && i === layers.length - 1} setLyrics={setLyrics} />}
        </View>
      ))}
      <Message />
    </View>
  );
}
export function TVShell() {
  useEffect(() => { const t = setTimeout(startBugs, 5000); return () => clearTimeout(t); }, []);
  return <><StatusBar hidden /><Frame /></>;
}

export function TVLogin() {
  const [id, setId] = useState(''), [pw, setPw] = useState(''), [field, setField] = useState<'id' | 'pw'>('id');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const { note } = useSignInInfo();
  useEffect(() => listenToRemote(), []);
  const submit = async () => {
    if (busy || !id.trim() || !pw) return;
    setBusy(true); setErr('');
    try { await signIn(id, pw); } catch (e: any) { setErr(e?.message || 'Couldn’t sign in.'); setBusy(false); }
  };
  const row = (k: 'id' | 'pw', label: string, value: string, hint: string) => (
    <Focusable label={label} onPress={() => setField(k)} style={{ backgroundColor: GLASS, borderColor: field === k ? C.amber : EDGE, borderRadius: d(20), paddingVertical: d(10), paddingHorizontal: d(16), gap: d(4) }} focused={{ backgroundColor: LIT }}>
      <Text style={{ color: field === k ? C.amber : C.dim, fontSize: d(11), fontWeight: '800' }}>{label}{field === k ? ' · typing here' : ''}</Text>
      <Text numberOfLines={1} style={{ color: value ? C.text : C.faint, fontSize: d(17), fontWeight: '600' }}>{value || hint}</Text>
    </Focusable>
  );
  return (
    <View style={[st.screen, { flex: 1, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', gap: d(48) }]}>
      <StatusBar hidden />
      <Evening />
      <Keys onChange={field === 'id' ? setId : setPw} extra={['@', '.', '_', '-', '+', '@gmail.com']} />
      <View style={{ flex: 1, gap: d(12) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(12) }}><AppMark size={d(44)} /><Text style={{ color: C.text, fontSize: d(30), fontFamily: F.display }}>Sign in to Mujik</Text></View>
        <Text style={{ color: C.dim, fontSize: d(14), lineHeight: d(20) }}>Use the same account as on your phone, and your songs and playlists are here too.</Text>
        {row('id', 'EMAIL OR PHONE NUMBER', id, 'you@example.com')}
        {row('pw', 'PASSWORD', pw.replace(/./g, '•'), 'Password')}
        <Text style={{ color: C.faint, fontSize: d(12), minHeight: d(17) }}>{note}</Text>
        {!!err && <Text style={{ color: '#ff6b6b', fontSize: d(14) }}>{err}</Text>}
        <View style={{ flexDirection: 'row' }}><Button label={busy ? 'Signing in…' : 'Continue'} main={!!id.trim() && !!pw} onPress={() => { void submit(); }} /></View>
        <Signature style={{ alignSelf: 'flex-start', marginTop: d(10) }} />
        <Text style={{ color: C.dim, fontSize: d(11), lineHeight: d(16) }}>{SHORT}</Text>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  // TVs may cut off the outer few percent of the picture
  screen: { flex: 1, paddingHorizontal: d(40), paddingVertical: d(27) },
  hidden: { display: 'none' },
  title: { color: C.text, fontSize: d(30), fontFamily: F.display, marginBottom: d(10) },
  rowTitle: { color: C.text, fontSize: d(17), fontFamily: F.displayB, marginBottom: d(6) },
  button: { flexDirection: 'row', alignItems: 'center', gap: d(8), height: d(40), paddingHorizontal: d(17), borderRadius: d(20), borderWidth: d(1), borderColor: EDGE, backgroundColor: GLASS },
  pane: { backgroundColor: GLASS, borderWidth: d(1), borderColor: EDGE },
  tab: { width: d(84), height: d(54), alignItems: 'center', justifyContent: 'center', gap: d(2), borderRadius: d(20) },
  dot: { width: d(50), height: d(28), borderRadius: d(14), alignItems: 'center', justifyContent: 'center' },
  box: { flexDirection: 'row', alignItems: 'center', gap: d(10), height: d(44), paddingHorizontal: d(16), marginBottom: d(14), borderRadius: d(22), backgroundColor: GLASS, borderWidth: d(1), borderColor: EDGE },
  words: { borderRadius: d(26), paddingHorizontal: d(20), paddingVertical: d(14), gap: d(6) },
  card: { width: d(CARD), padding: d(5), marginRight: d(GAP), borderRadius: d(24) },
  lit: { backgroundColor: LIT },
  cardTitle: { color: C.text, fontSize: d(13), fontWeight: '700', marginTop: d(6), paddingHorizontal: d(3) },
  cardSub: { color: C.dim, fontSize: d(11), paddingHorizontal: d(3) },
  time: { color: C.dim, fontSize: d(12), width: d(40) },
  side: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: d(12) },
});
