/**
 * Mujik on a television. Made for cheap TVs with little memory: one page is mounted at a time, rows only draw what is near the
 * screen, covers are asked for in the size they are shown, and there are no gradients, shadows or animations. The player reports its
 * position twice a second, so pages read single values out of the store (useTv) instead of being drawn again each time.
 */
import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, FlatList, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Group, SearchAll, Track, albumTracks, artistPage, audiusTrending, findCover, resolveArtistId, searchAll, suggest, trending } from './api';
import { signIn, signOut, useAuth, userLabel } from './auth';
import { pushBack } from './back';
import { useConnect } from './connect';
import { Shelves, useBecause, useTasteShelves } from './home';
import { Icon } from './icon';
import { usePlaylists } from './playlists';
import { GENRES, LANGUAGES, Prefs, loadPrefs, savePrefs } from './prefs';
import { Store, useStore } from './store';
import { actFor, playerAct, useKeys } from './shortcuts';
import { SCRIPT_NAMES } from './translit';
import { d } from './tv';
import { Focusable, listenToRemote, useRemote } from './tvfocus';
import { AppMark, C, F, IconName, LOADING, Signature, fmt, setLetters, useLyrics } from './ui';
import { checkNow, updateLabel } from './updates';
import { setVideoOpen, setVideoRect, useVideoOpen, useVideoReady } from './video';

const appVersion = require('../version.json').version as string;
const NO_PREFS: Prefs = { languages: [], genres: [], artists: [] };

/* ---------- The store, one value at a time ---------- */
let snap: Store;
const subs = new Set<() => void>();
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** `pick` must return a plain value or something the store already holds, never a new object. */
const useTv = <T,>(pick: (s: Store) => T): T => useSyncExternalStore(subscribe, () => pick(snap), () => pick(snap));
/** Keeps `snap` current. Its children are always the same element, so they are not drawn again with it. */
function StoreTap({ children }: { children: React.ReactNode }) {
  const store = useStore();
  const ready = useSyncExternalStore(subscribe, () => !!snap, () => false);
  useLayoutEffect(() => { snap = store; subs.forEach((f) => f()); }, [store]);
  useLayoutEffect(() => () => { snap = undefined as unknown as Store; }, []); // the next account starts with its own
  return ready ? children : null;
}

/* ---------- Pieces ---------- */
/** The same cover, no larger than it is shown: decoding big pictures is what fills a cheap TV's memory. */
const smaller = (u: string, px: number) => u
  .replace(/=w\d+-h\d+/, `=w${px}-h${px}`)
  .replace(/\/hqdefault\.jpg/, px <= 260 ? '/mqdefault.jpg' : '/hqdefault.jpg')
  .replace(/\/\d+x\d+(bb)?(\.\w+)$/, (all, bb, ext) => (/mzstatic/.test(u) ? `/${px}x${px}${bb || ''}${ext}` : all));
const Cover = memo(function Cover({ uri, size, title, by, round }: { uri?: string; size: number; title: string; by?: string; round?: boolean }) {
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
  const box = { width: d(size), height: d(size), borderRadius: round ? d(size / 2) : d(8), backgroundColor: C.cardHover };
  if (src && src !== bad) return <Image source={{ uri: smaller(src, size > 150 ? 480 : 240) }} resizeMethod="resize" fadeDuration={0} onError={() => setBad(src)} style={box} />;
  return <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}><Icon name={round ? 'person' : 'musical-notes'} size={d(size * 0.35)} color={C.faint} /></View>;
});

function Button({ label, icon, onPress, grab, on }: { label: string; icon?: IconName; onPress: () => void; grab?: boolean; on?: boolean }) {
  return (
    <Focusable label={label} onPress={onPress} grab={grab} style={[st.button, on && { backgroundColor: C.green }]} focused={{ backgroundColor: C.text }}>
      {(f) => <>
        {!!icon && <Icon name={icon} size={d(16)} color={f || on ? '#1A0F14' : C.text} />}
        <Text style={{ color: f || on ? '#1A0F14' : C.text, fontSize: d(14), fontWeight: '700' }}>{label}</Text>
      </>}
    </Focusable>
  );
}
const Note = ({ children }: { children: string }) => <Text style={{ color: C.dim, fontSize: d(15), padding: d(16) }}>{children}</Text>;

const CARD = 124, GAP = 10;
type CardItem = { key: string; title: string; sub: string; art: string; by?: string; round?: boolean; open: () => void };
const TvCard = memo(function TvCard({ c, grab, onFocus }: { c: CardItem; grab: boolean; onFocus: (key: string) => void }) {
  return (
    <Focusable label={`${c.title}, ${c.sub}`} onPress={c.open} grab={grab} onFocus={() => onFocus(c.key)} style={{ width: d(CARD), padding: d(5), marginRight: d(GAP) }} focused={{ backgroundColor: C.cardHover }}>
      <Cover uri={c.art} size={CARD - 14} title={c.title} by={c.by} round={c.round} />
      <Text numberOfLines={1} style={{ color: C.text, fontSize: d(13), fontWeight: '700', marginTop: d(6) }}>{c.title}</Text>
      <Text numberOfLines={1} style={{ color: C.dim, fontSize: d(11) }}>{c.sub}</Text>
    </Focusable>
  );
});
const Row = memo(function Row({ title, items, grab, onFocus }: { title: string; items: CardItem[]; grab: string | null; onFocus: (key: string) => void }) {
  return (
    <View style={{ height: d(ROW) }}>
      <Text numberOfLines={1} style={st.rowTitle}>{title}</Text>
      <FlatList horizontal data={items} extraData={grab} keyExtractor={(x) => x.key} renderItem={({ item }) => <TvCard c={item} grab={grab === item.key} onFocus={onFocus} />}
        getItemLayout={(_, i) => ({ length: d(CARD) + d(GAP), offset: (d(CARD) + d(GAP)) * i, index: i })}
        initialNumToRender={7} maxToRenderPerBatch={4} windowSize={5} showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'flex-start' }} />
    </View>
  );
});
const ROW = 204;
const songCards = (row: string, tracks: Track[]): CardItem[] => tracks.slice(0, 20).map((t, i) => ({
  key: `${row}|${t.id}|${i}`, title: t.title, sub: t.artist, art: t.art, by: t.artist, open: () => { snap.playList(tracks, i); },
}));

/* ---------- Pages ---------- */
type Tab = 'home' | 'search' | 'liked' | 'playlists' | 'account';
type Detail = { title: string; load: () => Promise<{ tracks: Track[]; albums?: Group[] }> };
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
  const mine = useTasteShelves(prefs), because = useBecause();
  const favs = useTv((s) => s.favs);
  const [more, setMore] = useState<Shelves>([]);
  useEffect(() => {
    let live = true;
    void Promise.all([audiusTrending(20).catch(() => [] as Track[]), trending().catch(() => [] as Track[])]).then(([a, l]) => {
      if (live) setMore([{ title: 'Trending indie tracks', tracks: a }, { title: 'Popular worldwide this week', tracks: l }]);
    });
    return () => { live = false; };
  }, []);
  const rows = useMemo(() => (mine === null ? [] : [...because, ...mine, { title: 'Your liked songs', tracks: favs }, ...more])
    .filter((r) => r.tracks.length > 0).map((r) => ({ title: r.title, items: songCards(r.title, r.tracks) })), [mine, because, favs, more]);
  const { grab, onFocus: remember } = useFocusMemory(active);
  const first = rows[0]?.items[0]?.key;
  // The first card has the focus when the page opens. Rows that arrive above it take it over, unless the remote was used by then.
  const [start, setStart] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  if (first && first !== start && !moved) setStart(first);
  const onFocus = useCallback((k: string) => { remember(k); if (k !== start) setMoved(true); }, [remember, start]);
  if (!rows.length) return <Note>{LOADING}</Note>;
  return (
    <FlatList data={rows} extraData={grab ?? start} keyExtractor={(r) => r.title} renderItem={({ item }) => <Row title={item.title} items={item.items} grab={rowGrab(grab ?? start, item.items)} onFocus={onFocus} />}
      getItemLayout={(_, index) => ({ length: d(ROW), offset: d(ROW) * index, index })}
      initialNumToRender={3} maxToRenderPerBatch={1} windowSize={3} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: d(40) }} />
  );
}
/** Only the row that holds the button hears about it, so the others are not drawn again. */
const rowGrab = (key: string | null, items: CardItem[]) => (key && items.some((x) => x.key === key) ? key : null);

const LINE = 54;
const SongLine = memo(function SongLine({ t, i, play, grab }: { t: Track; i: number; play: (i: number) => void; grab?: boolean }) {
  const on = useTv((s) => s.current?.id === t.id);
  return (
    <Focusable label={`${t.title}, ${t.artist}`} onPress={() => play(i)} grab={grab} style={{ height: d(LINE), flexDirection: 'row', alignItems: 'center', gap: d(12), paddingHorizontal: d(8) }} focused={{ backgroundColor: C.cardHover }}>
      <Cover uri={t.art} size={40} title={t.title} by={t.artist} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: on ? C.amber : C.text, fontSize: d(15), fontWeight: '700' }}>{t.title}</Text>
        <Text numberOfLines={1} style={{ color: C.dim, fontSize: d(12) }}>{t.artist}</Text>
      </View>
      {t.ms > 0 && <Text style={{ color: C.dim, fontSize: d(12) }}>{fmt(t.ms / 1000)}</Text>}
    </Focusable>
  );
});
function SongList({ title, tracks, albums, empty, go }: { title: string; tracks: Track[]; albums?: Group[]; empty: string; go: Go }) {
  const play = useCallback((i: number) => { snap.playList(tracks, i); }, [tracks]);
  const cards = useMemo(() => groupCards(go, 'albums', albums || []), [albums, go]);
  const head = (
    <View>
      <Text numberOfLines={1} style={st.title}>{title}</Text>
      {tracks.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: d(10), marginBottom: d(10) }}>
          <Button grab label="Play" icon="play" onPress={() => { if (snap.shuffle) snap.toggleShuffle(); play(0); }} />
          <Button label="Shuffle" icon="shuffle" onPress={() => { if (!snap.shuffle) snap.toggleShuffle(); play(Math.floor(Math.random() * tracks.length)); }} />
        </View>
      ) : <Note>{empty}</Note>}
    </View>
  );
  return (
    <FlatList data={tracks} keyExtractor={(t, i) => t.id + i} renderItem={({ item, index }) => <SongLine t={item} i={index} play={play} />}
      ListHeaderComponent={head} ListFooterComponent={cards.length ? <View style={{ marginTop: d(16) }}><Row title="Albums" items={cards} grab={null} onFocus={noop} /></View> : undefined}
      initialNumToRender={8} maxToRenderPerBatch={5} windowSize={5} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: d(30) }} />
  );
}
const noop = () => {};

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
  const favs = useTv((s) => s.favs);
  return <SongList title="Liked songs" tracks={favs} empty="Songs you like show up here." go={go} />;
}
function Playlists({ go }: { go: Go }) {
  const lists = usePlaylists();
  return (
    <FlatList data={lists} keyExtractor={(p) => p.id} ListHeaderComponent={<Text style={st.title}>Playlists</Text>} ListEmptyComponent={<Note>Playlists you make on your phone or computer show up here.</Note>}
      renderItem={({ item: p, index }) => (
        <Focusable grab={index === 0} label={p.name} onPress={() => go.open({ title: p.name, load: async () => ({ tracks: p.tracks }) })} style={{ height: d(LINE), flexDirection: 'row', alignItems: 'center', gap: d(12), paddingHorizontal: d(8) }} focused={{ backgroundColor: C.cardHover }}>
          <Cover uri={p.tracks[0]?.art} size={40} title={p.name} />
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
    <Focusable label={say || label} grab={grab} onPress={() => press(label)} style={{ width: d((wide || 1) * 38 + ((wide || 1) - 1) * 4), height: d(34), alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderRadius: d(7) }} focused={{ backgroundColor: C.text }}>
      {(on) => <Text style={{ color: on ? '#1A0F14' : C.text, fontSize: d(label.length > 1 ? 12 : 16), fontWeight: '700' }}>{label}</Text>}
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
    searchAll(x).then((r) => { if (asked.current === x) setRes({ q: x, r }); }).catch(() => { if (asked.current === x) setRes({ q: x, r: null, err: true }); });
  };
  const showing = !!res;
  useEffect(() => (showing ? pushBack(() => { asked.current = ''; setRes(null); }) : undefined), [showing]);
  const { grab, onFocus } = useFocusMemory(active);
  const rows = useMemo(() => {
    const r = res?.r;
    if (!r) return [];
    const songs = r.top.track ? [r.top.track, ...r.songs.filter((t) => t.id !== r.top.track!.id)] : r.songs;
    const artists = r.top.artist ? [r.top.artist, ...r.artists.filter((a) => a.id !== r.top.artist!.id)] : r.artists;
    return [
      { title: 'Songs', items: songs.slice(0, 20).map((t, i): CardItem => ({ key: `s|${t.id}|${i}`, title: t.title, sub: t.artist, art: t.art, by: t.artist, open: () => { snap.playRadio(t); } })) },
      { title: 'Artists', items: groupCards(go, 'ar', artists) },
      { title: 'Albums', items: groupCards(go, 'al', r.albums) },
    ].filter((x) => x.items.length);
  }, [res, go]);
  const words = [...new Set((q ? [q, ...hints] : []))].slice(0, 8);
  return (
    <View style={{ flex: 1 }}>
      <View style={st.box}><Icon name="search" size={d(18)} color={C.dim} /><Text numberOfLines={1} style={{ color: q ? C.text : C.faint, fontSize: d(18), fontWeight: '600' }}>{showing ? res!.q : text || 'What do you want to play?'}</Text></View>
      {showing ? (
        rows.length ? (
          <FlatList data={rows} extraData={grab} keyExtractor={(r) => r.title} getItemLayout={(_, index) => ({ length: d(ROW), offset: d(ROW) * index, index })}
            renderItem={({ item }) => <Row title={item.title} items={item.items} grab={rowGrab(grab ?? rows[0].items[0].key, item.items)} onFocus={onFocus} />} showsVerticalScrollIndicator={false} />
        ) : <Note>{res!.err ? 'Couldn’t search. Check your connection.' : res!.r ? 'Nothing found. Press Back and try other words.' : 'Searching…'}</Note>
      ) : (
        <View style={{ flexDirection: 'row', gap: d(28) }}>
          <Keys onChange={type} active={active} />
          <View style={{ flex: 1, gap: d(2) }}>
            {words.map((w) => (
              <Focusable key={w} label={`Search ${w}`} onPress={() => run(w)} style={{ height: d(38), justifyContent: 'center', paddingHorizontal: d(12) }} focused={{ backgroundColor: C.cardHover }}>
                <Text numberOfLines={1} style={{ color: C.text, fontSize: d(16), fontWeight: '600' }}>{w}</Text>
              </Focusable>
            ))}
            {!words.length && <Note>Pick letters on the left, then choose a suggestion here.</Note>}
          </View>
        </View>
      )}
    </View>
  );
}

function Account({ go }: { go: Go }) {
  const { auth } = useAuth();
  const { devices } = useConnect();
  const [msg, setMsg] = useState('');
  return (
    <View style={{ flex: 1, gap: d(10) }}>
      <Text style={st.title}>Account</Text>
      <Text style={{ color: C.text, fontSize: d(18), fontWeight: '700' }}>{userLabel(auth?.user)}</Text>
      <Text style={{ color: C.dim, fontSize: d(13) }}>Mujik {appVersion} · {updateLabel()}</Text>
      <Text style={{ color: C.dim, fontSize: d(13), maxWidth: d(560), lineHeight: d(19) }}>
        {devices.length ? `Also signed in: ${devices.map((x) => x.name).join(', ')}. Open the devices list there to control this TV.` : 'Sign in with the same account on your phone to use it as the remote: pick songs there and play them on this TV.'}
      </Text>
      <View style={{ flexDirection: 'row', gap: d(10), marginTop: d(8) }}>
        <Button grab label="Edit tastes" icon="options-outline" onPress={go.tastes} />
        <Button label="Check for updates" icon="cloud-download-outline" onPress={() => { setMsg('Checking…'); void checkNow(setMsg).then(setMsg); }} />
        <Button label="Sign out" icon="log-out-outline" onPress={() => { void signOut(); }} />
      </View>
      {!!msg && <Text style={{ color: C.amber, fontSize: d(14) }}>{msg}</Text>}
      <Text style={{ color: C.dim, fontSize: d(13), lineHeight: d(20), marginTop: d(8) }}>
        On the remote: red likes the song, green opens the lyrics, yellow the video, blue search. Channel up and down change the song.{'\n'}
        On a keyboard: Space plays, Ctrl ◀ ▶ changes the song, Shift ◀ ▶ skips 10 seconds, F likes, L lyrics, V video, Q queue, / search.
      </Text>
      <View style={{ flex: 1 }} />
      <Signature style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

function Tastes({ initial, onDone }: { initial: Prefs | null; onDone: (p: Prefs) => void }) {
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
      <Text style={st.title}>What do you like to listen to?</Text>
      {group('Languages', 'languages', LANGUAGES)}
      {group('Genres & moods', 'genres', GENRES)}
      <View style={{ flexDirection: 'row', gap: d(10), marginTop: d(12) }}><Button label="Done" icon="checkmark" onPress={() => onDone(p)} /></View>
    </View>
  );
}

/* ---------- Now playing ---------- */
const STEP = 10;
const jump = (by: number) => { if (snap.duration > 0) snap.seek(Math.max(0, Math.min(snap.duration - 1, snap.position + by))); };
function Progress() {
  const pos = useTv((s) => Math.floor(s.position)), dur = useTv((s) => Math.floor(s.duration || 0));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(12) }}>
      <Text style={st.time}>{fmt(pos)}</Text>
      <View style={{ flex: 1, height: d(5), borderRadius: d(3), backgroundColor: 'rgba(247,241,255,0.18)' }}>
        <View style={{ width: `${dur ? Math.min(100, (pos / dur) * 100) : 0}%`, height: '100%', borderRadius: d(3), backgroundColor: C.green }} />
      </View>
      <Text style={[st.time, { textAlign: 'right' }]}>{fmt(dur)}</Text>
    </View>
  );
}
/** The bar runs across the whole page, so left and right have nowhere else to go while it has the focus. */
function SeekBar() {
  const [on, setOn] = useState(false);
  useRemote((k) => { if (k !== 'left' && k !== 'right') return false; jump(k === 'left' ? -STEP : STEP); return true; }, on);
  return <Focusable label="Seek" onFocus={() => setOn(true)} onBlur={() => setOn(false)} onPress={() => snap.togglePlay()} style={{ paddingHorizontal: d(8), height: d(30), justifyContent: 'center' }}><Progress /></Focusable>;
}
/** A few lines next to the cover. OK opens them all. */
function Lines({ onOpen }: { onOpen: () => void }) {
  const { data, failed, lines, active, scripts, script } = useLyrics();
  if (data === undefined) return failed ? <Text style={{ color: C.faint, fontSize: d(15) }}>Couldn’t load the lyrics. Trying again…</Text> : null;
  if (!data) return <Text style={{ color: C.faint, fontSize: d(15) }}>No lyrics found for this song.</Text>;
  if (!lines.length) return <View style={{ flexDirection: 'row' }}><Button label="Read the lyrics" icon="reader-outline" onPress={onOpen} /></View>;
  const at = Math.max(0, active);
  return (
    <View style={{ gap: d(6) }}>
      <Focusable label="Open the lyrics" onPress={onOpen} style={{ gap: d(6), paddingHorizontal: d(10), paddingVertical: d(6), marginLeft: d(-12) }} focused={{ backgroundColor: C.card }}>
      {[-1, 0, 1, 2].map((k) => {
        const l = lines[at + k];
        const on = at + k === active;
        return <Text key={k} numberOfLines={2} style={{ color: on ? C.text : C.faint, fontSize: d(on ? 23 : 18), fontFamily: F.displayB }}>{l ? l.text || '♪' : ' '}</Text>;
      })}
      </Focusable>
      {scripts.length > 1 && (
        <View style={{ flexDirection: 'row', marginTop: d(4) }}>
          <Button label={SCRIPT_NAMES[script]} icon="language-outline" onPress={() => { const n = scripts[(scripts.indexOf(script) + 1) % scripts.length]; setLetters(n === scripts[0] ? null : n); }} />
        </View>
      )}
    </View>
  );
}
const LyricRow = memo(function LyricRow({ i, text, on, picked, put }: { i: number; text: string; on: boolean; picked: boolean; put: (i: number, y: number, h: number) => void }) {
  return (
    <View onLayout={(e) => put(i, e.nativeEvent.layout.y, e.nativeEvent.layout.height)} style={{ paddingHorizontal: d(16), paddingVertical: d(7), borderRadius: d(12), borderWidth: d(2), borderColor: picked ? C.text : 'transparent', backgroundColor: picked ? C.cardHover : 'transparent' }}>
      <Text style={{ color: on ? C.amber : picked ? C.text : C.dim, fontSize: d(25), lineHeight: d(33), fontFamily: F.displayB }}>{text || '♪'}</Text>
    </View>
  );
});
/**
 * All the lyrics. Up and down pick a line, OK plays from it; left alone, the page follows the song. One button fills the page, so the
 * remote never leaves it, and the lines are moved as one picture by the system, which stays smooth on a slow TV.
 */
function LyricsPage({ onClose }: { onClose: () => void }) {
  const { data, failed, lines, active, offset } = useLyrics();
  const title = useTv((s) => s.current?.title), playing = useTv((s) => s.playing);
  const timed = lines.length > 0;
  const rows = useMemo(() => (timed ? lines.map((l) => l.text) : (data?.plain || '').split('\n')), [timed, lines, data]);
  const [picked, setPicked] = useState<number | null>(null);
  const [room, setRoom] = useState(0);
  const [laid, setLaid] = useState(0); // the lines report their places after they are drawn
  const [y] = useState(() => new Animated.Value(0));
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
    const to = room * 0.42 - p.y - p.h / 2;
    if (!moved.current) { moved.current = true; y.setValue(to); return; }
    const go = Animated.timing(y, { toValue: to, duration: picked === null ? 600 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    go.start();
  }, [at, room, laid, picked, y]);
  const letGo = (ms: number) => { clearTimeout(timer.current); if (timed) timer.current = setTimeout(() => setPicked(null), ms); };
  useRemote((k) => {
    if (k === 'up' || k === 'down') { setPicked(Math.max(0, Math.min(rows.length - 1, at + (k === 'up' ? -1 : 1)))); letGo(12_000); return true; }
    if (k === 'left' || k === 'right') { jump(k === 'left' ? -STEP : STEP); return true; }
    return false;
  });
  const ok = () => {
    if (!timed || picked === null) { snap.togglePlay(); return; }
    snap.seek(Math.max(0, lines[picked].t - offset));
    if (!snap.playing) snap.togglePlay();
    letGo(1500); // by then the song is there
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(16), marginBottom: d(10) }}>
        <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: d(18), fontFamily: F.displayB }}>{title}</Text>
        <Text style={{ color: C.dim, fontSize: d(12) }}>{timed ? `▲ ▼ pick a line   OK ${picked === null ? (playing ? 'pauses' : 'plays') : 'plays from it'}` : '▲ ▼ scroll'}   ◀ ▶ skip {STEP} seconds   Back closes</Text>
      </View>
      <Focusable grab label="Lyrics" onPress={ok} style={{ flex: 1, borderWidth: 0 }}>
        <View onLayout={(e) => setRoom(e.nativeEvent.layout.height)} style={{ flex: 1, overflow: 'hidden' }}>
          {data === undefined ? <Note>{failed ? 'Couldn’t load the lyrics. Trying again…' : LOADING}</Note> : !data ? <Note>No lyrics found for this song.</Note> : (
            <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: [{ translateY: y }] }}>
              {rows.map((text, i) => <LyricRow key={i} i={i} text={text} on={timed && i === active} picked={i === picked} put={put} />)}
            </Animated.View>
          )}
        </View>
      </Focusable>
      <Progress />
    </View>
  );
}
function RoundBtn({ icon, label, onPress, grab, big, color }: { icon: IconName; label: string; onPress: () => void; grab?: boolean; big?: boolean; color?: string }) {
  const size = big ? 56 : 44;
  return (
    <Focusable label={label} onPress={onPress} grab={grab} style={{ width: d(size), height: d(size), borderRadius: d(size / 2), alignItems: 'center', justifyContent: 'center', backgroundColor: big ? C.green : C.cardHover }} focused={{ backgroundColor: C.text }}>
      {(on) => <Icon name={icon} size={d(big ? 26 : 20)} color={on || big ? '#1A0F14' : color || C.text} />}
    </Focusable>
  );
}
/** Shown while the song on screen is playing on another device. */
function PlayHere() {
  const { remote, me, send } = useConnect();
  if (!remote) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(12), marginBottom: d(16) }}>
      <Text numberOfLines={1} style={{ color: C.mint, fontSize: d(15), fontWeight: '700', flexShrink: 1 }}>{remote.state?.playing ? 'Playing' : 'Paused'} on {remote.name}</Text>
      <Focusable label="Play on this TV" onPress={() => send(remote.id, { type: 'handoff', to: me })} style={{ backgroundColor: C.card, borderRadius: d(20), paddingHorizontal: d(16), paddingVertical: d(8) }}>
        <Text style={{ color: C.text, fontSize: d(14), fontWeight: '700' }}>Play on this TV</Text>
      </Focusable>
    </View>
  );
}
function Player({ go, active, lyrics, setLyrics }: { go: Go; active: boolean; lyrics: boolean; setLyrics: (on: boolean) => void }) {
  const t = useTv((s) => s.current), playing = useTv((s) => s.playing), hasVideo = useTv((s) => s.hasVideo);
  const liked = useTv((s) => !!s.current && s.isFav(s.current)), shuffle = useTv((s) => s.shuffle), repeat = useTv((s) => s.repeat);
  const video = useVideoOpen();
  if (!t) return <Note>Nothing is playing. Press Back and pick a song.</Note>;
  if (video) return <Video />;
  if (lyrics) return <LyricsPage key={t.id} onClose={() => setLyrics(false)} />;
  return (
    <View style={{ flex: 1, justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', gap: d(32), flex: 1, alignItems: 'center' }}>
        <Cover key={t.id} uri={t.art} size={250} title={t.title} by={t.artist} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ color: C.text, fontSize: d(32), lineHeight: d(38), fontFamily: F.display }}>{t.title}</Text>
          <Text numberOfLines={1} style={{ color: C.dim, fontSize: d(17), marginTop: d(4), marginBottom: d(22) }}>{t.artist}</Text>
          <PlayHere />
          <Lines onOpen={() => setLyrics(true)} />
        </View>
      </View>
      <SeekBar />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: d(14), marginTop: d(10) }}>
        <RoundBtn icon="shuffle" label="Shuffle" color={shuffle ? C.amber : undefined} onPress={() => snap.toggleShuffle()} />
        <RoundBtn icon="play-skip-back" label="Previous" onPress={() => snap.prev()} />
        <RoundBtn big grab={active} icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onPress={() => snap.togglePlay()} />
        <RoundBtn icon="play-skip-forward" label="Next" onPress={() => snap.next()} />
        <RoundBtn icon="repeat" label={repeat === 'one' ? 'Repeat one song' : 'Repeat'} color={repeat === 'off' ? undefined : repeat === 'one' ? C.mint : C.amber} onPress={() => snap.cycleRepeat()} />
        <RoundBtn icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Unlike' : 'Like'} color={liked ? C.green : undefined} onPress={() => { if (snap.current) snap.toggleFav(snap.current); }} />
        <RoundBtn icon="list" label="Queue" onPress={() => go.open({ title: 'Up next', load: async () => ({ tracks: snap.queue.slice(snap.index + 1) }) })} />
        {hasVideo && <RoundBtn icon="videocam-outline" label="Video" onPress={() => snap.showVideo(!snap.videoOn)} />}
      </View>
    </View>
  );
}
/** The video fills the screen. It is drawn above everything else (see YouTubeHost), so it makes room at the bottom for the song's
 * name and progress, for a few seconds after the remote is used. */
function Video() {
  const t = useTv((s) => s.current), playing = useTv((s) => s.playing);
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
      <Focusable grab label={playing ? 'Pause' : 'Play'} onPress={() => { wake(); snap.togglePlay(); }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: d(84), alignItems: 'center', justifyContent: 'center', borderWidth: 0 }}>
        {!ready && !!t && <><Cover uri={t.art} size={200} title={t.title} by={t.artist} /><Text style={{ color: C.dim, fontSize: d(14), marginTop: d(12) }}>{playing ? 'Loading the video…' : 'Paused'}</Text></>}
      </Focusable>
      <View style={{ position: 'absolute', left: d(48), right: d(48), bottom: d(18), height: d(58), justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: d(16), fontWeight: '700' }}>{t?.title} · {t?.artist}</Text>
          <Text style={{ color: C.dim, fontSize: d(12) }}>OK pauses   ◀ ▶ skip {STEP} seconds   Back closes</Text>
        </View>
        <Progress />
      </View>
    </View>
  );
}

/* ---------- Frame ---------- */
const TABS: [Tab, string, IconName][] = [['home', 'Home', 'home-outline'], ['search', 'Search', 'search'], ['liked', 'Liked', 'heart-outline'], ['playlists', 'Playlists', 'albums-outline'], ['account', 'Account', 'options-outline']];
const Rail = memo(function Rail({ tab, setTab, player }: { tab: Tab; setTab: (t: Tab) => void; player: () => void }) {
  const t = useTv((s) => s.current), playing = useTv((s) => s.playing);
  return (
    <View style={{ width: d(92), alignItems: 'center', gap: d(4) }}>
      <AppMark size={d(36)} style={{ marginBottom: d(10) }} />
      {TABS.map(([k, label, icon]) => (
        <Focusable key={k} label={label} onPress={() => setTab(k)} style={st.tab} focused={{ backgroundColor: C.cardHover }}>
          <Icon name={icon} size={d(20)} color={tab === k ? C.amber : C.dim} />
          <Text style={{ color: tab === k ? C.amber : C.dim, fontSize: d(11), fontWeight: '700' }}>{label}</Text>
        </Focusable>
      ))}
      <View style={{ flex: 1 }} />
      {!!t && (
        <Focusable label={`Now playing: ${t.title}`} onPress={player} style={{ width: d(84), padding: d(4), alignItems: 'center' }} focused={{ backgroundColor: C.cardHover }}>
          <Cover key={t.id} uri={t.art} size={56} title={t.title} by={t.artist} />
          <Text numberOfLines={1} style={{ color: playing ? C.amber : C.dim, fontSize: d(10), fontWeight: '700', marginTop: d(4) }}>{playing ? 'Playing' : 'Paused'}</Text>
        </Focusable>
      )}
    </View>
  );
});
const Message = () => {
  const m = useTv((s) => s.message);
  if (!m || m === LOADING) return null;
  return <Text numberOfLines={2} style={{ position: 'absolute', bottom: d(24), alignSelf: 'center', maxWidth: d(600), backgroundColor: C.cardHover, color: C.text, fontSize: d(14), fontWeight: '600', paddingHorizontal: d(18), paddingVertical: d(10), borderRadius: d(20), overflow: 'hidden' }}>{m}</Text>;
};

type Layer = { id: number; page: Detail } | { id: number; player: true };
function Frame() {
  const [prefs, setPrefs] = useState<Prefs | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  useEffect(() => { void loadPrefs().then(setPrefs); }, []);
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
  const queue = useTv((s) => s.queue), index = useTv((s) => s.index), resolving = useTv((s) => s.resolving);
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
    if (playerAct(a, snap)) return true;
    if (a === 'lyrics' || a === 'video') {
      if (!snap.current || (a === 'video' && !snap.hasVideo)) return true;
      if (!inPlayer) player();
      if (a === 'video') { setLyrics(false); snap.showVideo(!snap.videoOn); } else { setVideoOpen(false); setLyrics(!lyrics); }
    } else if (a === 'queue') go.open({ title: 'Up next', load: async () => ({ tracks: snap.queue.slice(snap.index + 1) }) });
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
    if (k === 'info') { if (snap.current && !inPlayer) player(); return true; }
    if (k === 'playPause') snap.togglePlay();
    else if (k === 'play') { if (!snap.playing) snap.togglePlay(); }
    else if (k === 'pause') { if (snap.playing) snap.togglePlay(); }
    else if (k === 'next') snap.next();
    else if (k === 'previous') snap.prev();
    else return false;
    return true;
  });
  if (prefs === undefined) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (prefs === null || editing) return <Tastes initial={prefs} onDone={(p) => { setPrefs(p); savePrefs(p); setEditing(false); }} />;
  const base = !top;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {/* the page underneath stays as it was, hidden, so Back returns to the same spot */}
      <View style={[st.screen, { flexDirection: 'row', gap: d(20) }, !base && st.hidden]}>
        <Rail tab={tab} setTab={setTab} player={player} />
        <View style={{ flex: 1, minWidth: 0 }}>
          {tab === 'home' ? <Home prefs={prefs} active={base} /> : tab === 'search' ? <Search go={go} active={base} /> : tab === 'liked' ? <Liked go={go} /> : tab === 'playlists' ? <Playlists go={go} /> : <Account go={go} />}
        </View>
      </View>
      {layers.map((l, i) => (
        <View key={l.id} style={[st.screen, i < layers.length - 1 && st.hidden]}>
          {'page' in l ? <DetailPage page={l.page} go={go} /> : <Player go={go} active={i === layers.length - 1} lyrics={lyrics && i === layers.length - 1} setLyrics={setLyrics} />}
        </View>
      ))}
      <Message />
    </View>
  );
}
export function TVShell() {
  return <StoreTap><StatusBar hidden /><Frame /></StoreTap>;
}

export function TVLogin() {
  const [id, setId] = useState(''), [pw, setPw] = useState(''), [field, setField] = useState<'id' | 'pw'>('id');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => listenToRemote(), []);
  const submit = async () => {
    if (busy || !id.trim() || !pw) return;
    setBusy(true); setErr('');
    try { await signIn(id, pw); } catch (e: any) { setErr(e?.message || 'Couldn’t sign in.'); setBusy(false); }
  };
  const row = (k: 'id' | 'pw', label: string, value: string, hint: string) => (
    <Focusable label={label} onPress={() => setField(k)} style={{ backgroundColor: C.panel, padding: d(12), gap: d(4) }} focused={{ backgroundColor: C.cardHover }}>
      <Text style={{ color: field === k ? C.amber : C.dim, fontSize: d(11), fontWeight: '800' }}>{label}{field === k ? ' · typing here' : ''}</Text>
      <Text numberOfLines={1} style={{ color: value ? C.text : C.faint, fontSize: d(17), fontWeight: '600' }}>{value || hint}</Text>
    </Focusable>
  );
  return (
    <View style={[st.screen, { flex: 1, backgroundColor: C.bg, flexDirection: 'row', alignItems: 'center', gap: d(48) }]}>
      <StatusBar hidden />
      <Keys onChange={field === 'id' ? setId : setPw} extra={['@', '.', '_', '-', '+', '@gmail.com']} />
      <View style={{ flex: 1, gap: d(12) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: d(12) }}><AppMark size={d(44)} /><Text style={{ color: C.text, fontSize: d(30), fontFamily: F.display }}>Sign in to Mujik</Text></View>
        <Text style={{ color: C.dim, fontSize: d(14), lineHeight: d(20) }}>Use the same account as on your phone, and your songs and playlists are here too.</Text>
        {row('id', 'EMAIL OR PHONE NUMBER', id, 'you@example.com')}
        {row('pw', 'PASSWORD', pw.replace(/./g, '•'), 'Password')}
        <Text style={{ color: C.faint, fontSize: d(12) }}>For now every account uses the password 123456.</Text>
        {!!err && <Text style={{ color: '#ff6b6b', fontSize: d(14) }}>{err}</Text>}
        <View style={{ flexDirection: 'row' }}><Button label={busy ? 'Signing in…' : 'Continue'} on={!!id.trim() && !!pw} onPress={() => { void submit(); }} /></View>
        <Signature style={{ alignSelf: 'flex-start', marginTop: d(10) }} />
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
  button: { flexDirection: 'row', alignItems: 'center', gap: d(8), height: d(38), paddingHorizontal: d(16), borderRadius: d(19), backgroundColor: C.cardHover },
  tab: { width: d(84), height: d(50), alignItems: 'center', justifyContent: 'center', gap: d(3) },
  box: { flexDirection: 'row', alignItems: 'center', gap: d(10), height: d(44), paddingHorizontal: d(16), marginBottom: d(14), borderRadius: d(14), backgroundColor: C.panel },
  time: { color: C.dim, fontSize: d(12), width: d(40) },
});
