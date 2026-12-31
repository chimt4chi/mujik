import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, LayoutChangeEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AutoUpdate } from './src/updates';
import { Login } from './src/Login';
import { signOut, useAuth, userLabel } from './src/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './src/icon';
import { Aurora, Glass, glass, setFloor, useFloor } from './src/glass';
import { HomeGhost, Loader } from './src/loading';
import { Intro } from './src/Intro';
import { Enter, Glide, Melt, Pane, Press, Show } from './src/motion';
import { pushBack } from './src/back';
import { actFor, playerAct, press, useKeys } from './src/shortcuts';
import { Door, useDoor } from './src/door';
import { SentSong } from './src/SentSong';
import { Legal } from './src/Legal';
import { Settings } from './src/Settings';
import { ShortcutsHelp } from './src/ShortcutsHelp';
import { VoiceScreen } from './src/VoiceScreen';
import { HEARS } from './src/ears';
import { openVoice } from './src/voice';
import { MenuItem, menuSwipe, SideMenu } from './src/SideMenu';
import { touched } from './src/attention';
import { after } from './src/timers';
import { VideoScreen } from './src/VideoScreen';
import { setPlayerOpen, setVideoOpen, useVideoOpen } from './src/video';
import { greeting, useBecause, useForYou, useOften, useTasteShelves } from './src/home';
import { isTV } from './src/tv';
import { TVLogin, TVShell } from './src/TVApp';
import { Track, UserError, albumTracks, artistCredits, resolveArtistId, artistPage, audiusTrending, categorySongs, expectSearch, freeSongs, findArtistId, releaseTracks, search, searchAll, suggest, trending } from './src/api';
import { StoreProvider, peek, usePick, useStore } from './src/store';
import { ConnectProvider, RemoteBar } from './src/connect';
import { YouTubeHost } from './src/YouTubeHost';
import { Art, Browser, DownloadsHead, IconBtn, LyricsModal, LyricsView, NewPlaylistBox, QueuePanel, C, F, duskPair, softPair, Card, EmptyState, GreenPlay, IconName, Page, PlayBar, Pill, QuickPick, Shelf, Skeleton, SongRow, tint, useWide, AppMark } from './src/ui';
import { MiniPlayer, PlayerSheet } from './src/player';
import { useSaved } from './src/saved';
import { ReportBug, Safe } from './src/ReportBug';
import { startBugs } from './src/bugs';
import { note } from './src/log';
import { StatsScreen } from './src/StatsScreen';
import { GetApp, GetAppPill, askedForApp } from './src/GetApp';
import { Onboarding } from './src/Onboarding';
import { FullPlayer } from './src/FullPlayer';
import { openFull, useFull } from './src/full';
import { getPlaylists, usePlaylists } from './src/playlists';
import { Prefs, savePrefs, showPrefs } from './src/prefs';
import { screen, startAnalytics, track } from './src/analytics';

/** The search page's text box, for the shortcut that jumps to it. */
const searchInput = React.createRef<React.ComponentRef<typeof TextInput>>();
const homePage = React.createRef<React.ComponentRef<typeof ScrollView>>();

type Tab = 'home' | 'search' | 'library' | 'settings';
type Lib = 'stats' | 'favorites' | 'queue' | 'playlists' | 'downloads';
type Nav = { tab: Tab; lib: Lib; /** asks the search page for songs that may be downloaded; a new number each time */ free?: number };
type Kind = 'all' | 'audius' | 'recording' | 'artist' | 'release-group';

const appVersion = require('./version.json').version as string;
const NO_PREFS: Prefs = { languages: [], genres: [], artists: [] };
const KINDS: readonly (readonly [Kind, string])[] = [['all', 'All'], ['recording', 'Songs'], ['artist', 'Artists'], ['release-group', 'Albums'], ['audius', 'Free downloads']];
const LIBS: readonly (readonly [Lib, string])[] = [['stats', 'Your stats'], ['favorites', 'Liked Songs'], ['playlists', 'Playlists'], ['downloads', 'Downloads']];
/** What the phone's Library tab holds; the other pages are opened from the side menu. */
const inLibrary = (l: Lib) => l === 'favorites' || l === 'playlists' || l === 'downloads';
const GENRES: [string, string][] = [
  ['Pop', '#8d67ab'], ['Hip-Hop', '#ba5d07'], ['Electronic', '#0d73ec'], ['Lo-fi', '#477d95'], ['Rock', '#e61e32'], ['Chill', '#1e3264'],
  ['Jazz', '#503750'], ['Classical', '#7d4b32'], ['Workout', '#af2896'], ['Focus', '#006450'], ['R&B', '#dc148c'], ['Indie', '#8c1932'],
];


function Pills<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18, paddingVertical: 12 }}>
      {items.map(([k, label]) => <Pill key={k} label={label} active={value === k} onPress={() => onChange(k)} />)}
    </ScrollView>
  );
}

/* ---------- Home ---------- */
const HomeTab = memo(function HomeTab({ go, prefs, onEdit, onGet }: { go: (n: Partial<Nav>) => void; prefs: Prefs; onEdit: () => void; onGet: () => void }) {
  // the open queue takes its part of the window: what counts is the room this page has
  const [room, setRoom] = useState(0);
  const wide = useWide(), floor = useFloor(), big = wide && (!room || room >= 700), four = big ? '25%' : '50%';
  const { favs, playList } = useStore('favs', 'playList');
  const [mood, setMood] = useState(''); // '' = the whole page
  const moods = useMemo(() => [['', 'For you'], ...[...new Set([...prefs.languages, ...prefs.genres])].slice(0, 6).map((m) => [m, m])] as [string, string][], [prefs]);
  const [lbTop, setLbTop] = useState<Track[]>([]);
  const [auTop, setAuTop] = useState<Track[]>([]);
  const mine = useTasteShelves(prefs);
  const ready = mine !== null;
  const because = useBecause(), forYou = useForYou(), often = useOften();
  useEffect(() => {
    trending().then(setLbTop).catch(() => {});
    audiusTrending(20).then(setAuTop).catch(() => {});
  }, []);
  // what you play most, what you liked last, then today's picks; songs that are merely popular only while nothing is known about you
  const quick = useMemo(() => [...often, ...favs.slice(-2).reverse(), ...forYou.flatMap((m) => m.tracks.slice(0, 3)), ...(mine ?? []).flatMap((m) => m.tracks.slice(0, 2)), ...favs, ...(ready ? [...auTop, ...lbTop] : [])].filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, big ? 8 : 6), [often, favs, forYou, mine, ready, auTop, lbTop, big]);
  const mix = forYou[0] ?? because[0];
  const shelf = (title: string, tracks: Track[]) => tracks.length > 0 && (
    <Shelf title={title}>
      {tracks.map((t, i) => (
        <Card key={t.id + i} title={t.title} sub={t.artist} art={t.art} track={t} onPress={() => playList(tracks, i, true)} />
      ))}
    </Shelf>
  );
  return (
    <ScrollView ref={homePage} onLayout={(e) => { const w = e.nativeEvent.layout.width; if (w > 0) setRoom(w); }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: wide ? 28 : 14, paddingBottom: 28 + floor }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, paddingHorizontal: 18 }}>
        <Text accessibilityRole="header" style={[st.greet, big && { fontSize: 48, lineHeight: 54, letterSpacing: -1.6 }]}>{greeting()}</Text>
        {wide && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
            <Pressable onPress={onEdit}><Text style={{ color: C.dim, fontWeight: '700' }}>Edit tastes</Text></Pressable>
            <GetAppPill onPress={onGet} />
          </View>
        )}
      </View>
      {!wide && <View style={{ flexDirection: 'row', paddingHorizontal: 18 }}><GetAppPill onPress={onGet} /></View>}
      {moods.length > 1 && <Pills items={moods} value={mood} onChange={setMood} />}
      {mood ? <Mood key={mood} name={mood} /> : <>
      <View style={[st.quickGrid, moods.length < 2 && { marginTop: 12 }]}>
        {!ready && quick.length === 0 && [0, 1, 2, 3, 4, 5].map((k) => (
          <View key={k} style={{ width: four, padding: 5 }}><View style={{ height: wide ? 76 : 64, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.08)' }} /></View>
        ))}
        {quick.map((t, i) => (
          <Enter key={t.id} i={i} style={{ width: four, padding: 5 }}>
            <QuickPick t={t} onPress={() => playList(quick, i, true)} />
          </Enter>
        ))}
      </View>
      {!!mix && (
        <Enter y={20} ms={460} style={{ marginHorizontal: 18, marginTop: 12 }}>
          <LinearGradient colors={['#D9482F', '#8C2B6A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.6 }} style={{ borderRadius: big ? 40 : 32, padding: big ? 22 : 18, flexDirection: 'row', alignItems: 'center', gap: big ? 24 : 16 }}>
            <Art uri={mix.tracks[0].art} seed={mix.tracks[0].title} by={mix.tracks[0].artist} size={big ? 116 : 92} radius={big ? 32 : 24} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: '#FFE9E2', fontSize: big ? 15 : 13 }}>Made for you today</Text>
              <Text numberOfLines={big ? 2 : 3} style={{ color: C.text, fontSize: big ? 32 : 21, lineHeight: big ? 36 : 24, fontFamily: big ? F.display : F.displayB, letterSpacing: big ? -0.8 : -0.4, marginTop: 4 }}>{mix.title}</Text>
            </View>
            <Press depth={0.9} accessibilityRole="button" accessibilityLabel="Play the mix" onPress={() => playList(mix.tracks, 0, true)}
              style={{ height: big ? 64 : 56, minWidth: 56, paddingHorizontal: big ? 24 : 0, borderRadius: big ? 22 : 18, backgroundColor: '#FFE7DF', flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="play" size={26} color="#2A0B08" />
              {big && <Text style={{ color: '#2A0B08', fontSize: 17, fontWeight: '700' }}>Play the mix</Text>}
            </Press>
          </LinearGradient>
        </Enter>
      )}
      {!ready && [0, 1].map((k) => (
        <View key={k} style={{ marginTop: 26 }}>
          <View style={{ width: 200, height: 24, borderRadius: 12, marginLeft: 18, marginBottom: 14, backgroundColor: 'rgba(255,255,255,0.08)' }} />
          <View style={{ flexDirection: 'row', gap: 14, paddingHorizontal: 18, overflow: 'hidden' }}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => <View key={c} style={{ width: wide ? 168 : 148, height: wide ? 168 : 148, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.06)' }} />)}
          </View>
        </View>
      ))}
      {ready && forYou.map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {ready && because.map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {(mine ?? []).map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {ready && shelf('Trending indie tracks', auTop)}
      {ready && shelf('Popular worldwide this week', lbTop)}
      {favs.length > 0 && shelf('Your liked songs', [...favs].reverse())}
      {ready && quick.length === 0 && <HomeGhost />}
      <Press onPress={() => go({ tab: 'search' })} style={st.cta}>
        <Text style={{ color: '#1A0F14', fontWeight: '800' }}>Find something to play</Text>
      </Press>
      </>}
    </ScrollView>
  );
});

/** Songs for one of the listener's own languages or genres, in place of the shelves. */
function Mood({ name }: { name: string }) {
  const [songs, setSongs] = useState<Track[] | null>(null);
  useEffect(() => {
    let live = true;
    categorySongs(name).catch(() => [] as Track[]).then((t) => { if (live) setSongs(t.slice(0, 40)); });
    return () => { live = false; };
  }, [name]);
  if (!songs) return <Skeleton />;
  if (!songs.length) return <EmptyState icon="musical-notes-outline" title="Couldn’t load these songs" text="Check your connection and try again." />;
  return <>{songs.map((t, i) => <Enter key={t.id + i} i={i}><SongRow t={t} first={!i} last={i === songs.length - 1} /></Enter>)}</>;
}

/* ---------- Search ---------- */
/** The keyword list while typing: matching past searches, then suggestions; what was typed is always there to pick. */
function keywords(text: string, hints: string[], history: string[]): { q: string; past: boolean }[] {
  const v = text.trim().toLowerCase();
  const past = history.filter((h) => h.toLowerCase().startsWith(v)).slice(0, 2);
  const seen = new Set<string>();
  return [...past.map((q) => ({ q, past: true })), ...[...(hints.some((h) => h.toLowerCase() === v) ? [] : [text.trim()]), ...hints].map((q) => ({ q, past: false }))]
    .filter(({ q }) => !seen.has(q.toLowerCase()) && !!seen.add(q.toLowerCase())).slice(0, 10);
}
/** A suggestion with the part still to be typed in bold. */
function Keyword({ q, typed }: { q: string; typed: string }) {
  const n = q.toLowerCase().startsWith(typed.trim().toLowerCase()) ? typed.trim().length : 0;
  return (
    <Text numberOfLines={1} style={{ flex: 1, color: C.dim, fontSize: 16, fontWeight: '500' }}>
      {q.slice(0, n)}<Text style={{ color: C.text, fontWeight: '700' }}>{q.slice(n)}</Text>
    </Text>
  );
}
const SearchTab = memo(function SearchTab({ free }: { free?: number }) {
  const wide = useWide(), floor = useFloor();
  const [text, setText] = useState('');
  const [root, setRoot] = useState<Page | null>(null);
  const busy = !!root || !!text;
  useEffect(() => {
    if (!busy) return;
    return pushBack(() => { offer(''); setText(''); setRoot(null); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  const [kind, setKind] = useState<Kind>('all');
  // Typing only offers keywords; results open once one is picked or the search is submitted.
  const [hints, setHints] = useState<string[]>([]);
  const typing = useRef('');
  const offer = (v: string) => {
    typing.current = v = v.trim();
    if (!v) { setHints([]); return; }
    setTimeout(() => {
      if (typing.current !== v) return;
      void suggest(v).then((l) => { if (typing.current === v) setHints(l); });
    }, 120);
    // a pause: most people are about to press search, so the answer is on its way already
    if (v.length > 2) setTimeout(() => { if (typing.current === v) expectSearch(v); }, 350);
  };
  const pick = (q: string) => {
    q = q.trim();
    if (!q) return;
    typing.current = '';
    Keyboard.dismiss();
    setText(q);
    run(q);
    remember(q);
  };
  const { navReq, clearNav } = useStore('navReq', 'clearNav');
  // Recent searches, kept on this device separately for each account.
  const { auth } = useAuth();
  const historyKey = `mujik.searches.${auth?.user.id ?? ''}`;
  const [history, setHistory] = useState<string[]>([]);
  useEffect(() => { AsyncStorage.getItem(historyKey).then((v) => setHistory(JSON.parse(v || '[]'))).catch(() => {}); }, [historyKey]);
  const saveHistory = (next: (h: string[]) => string[]) => setHistory((h) => {
    const n = next(h);
    AsyncStorage.setItem(historyKey, JSON.stringify(n)).catch(() => {});
    return n;
  });
  const remember = (q: string) => {
    q = q.trim();
    if (q.length >= 2) saveHistory((h) => [q, ...h.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12));
  };
  // Open an artist/album requested from elsewhere (player bar).
  useEffect(() => {
    if (!navReq || navReq.kind === 'queue' || !navReq.track) return;
    const t = navReq.track;
    if (navReq.kind === 'artist') {
      const c = navReq.credit || artistCredits(t)[0] || { name: t.artist };
      setRoot({ title: c.name, label: 'Artist', load: async () => {
        const id = await resolveArtistId(t.artist, c);
        if (!id) throw new UserError(`Couldn’t find an artist page for ${c.name}`);
        return { artist: await artistPage(id, c.name) };
      } });
    } else {
      setRoot({ title: t.album || t.title, label: 'Album', load: async () => ({
        tracks: t.rgId ? await albumTracks(t.rgId) : await releaseTracks(t.releaseId!),
      }) });
    }
    clearNav();
  }, [navReq]);
  const run = (q: string, k: Kind = 'all') => {
    q = q.trim();
    if (!q) return;
    setKind(k);
    // the words themselves stay on the device; only the shape of the search is reported
    track('search', { kind: k, length: q.length, words: q.split(/\s+/).length });
    setRoot({ title: q, radio: true, load: async () => {
      if (k === 'all') return { all: await searchAll(q) };
      const r = await search(k, q);
      return k === 'recording' || k === 'audius' ? { tracks: r as Track[] } : { groups: r as any };
    } });
  };
  useEffect(() => {
    if (!free) return;
    return after(0, () => {
      setText(''); offer(''); setKind('audius');
      setRoot({ title: 'Free to download', header: <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, paddingHorizontal: 20, paddingVertical: 10 }}>Songs their artists give away right now. To find more, search for anything and choose “Free downloads”.</Text>, load: async () => ({ tracks: await freeSongs() }) });
    });
  }, [free]);
  return (
    <View style={{ flex: 1 }}>
      {root ? <Browser root={root} top={FIELD} header={root.radio && <Pills items={KINDS} value={kind} onChange={(k) => run(root.title, k)} />} /> : text.trim() ? (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: FIELD + 6, paddingBottom: 24 + floor, paddingHorizontal: 8 }}>
          {keywords(text, hints, history).map(({ q, past }, i) => (
            <Enter key={q} i={i / 2} y={6} ms={200}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Search ${q}`} onPress={() => pick(q)} onPressIn={() => expectSearch(q)}
              style={({ hovered, pressed }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, minHeight: 50, borderRadius: 14, backgroundColor: hovered || pressed ? 'rgba(247,241,255,0.08)' : 'transparent' })}>
              <Icon name={past ? 'time-outline' : 'search'} size={20} color={C.dim} />
              <Keyword q={q} typed={text} />
            </Pressable>
            </Enter>
          ))}
        </ScrollView>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: FIELD, paddingBottom: 24 + floor }}>
          {history.length > 0 && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
                <Text style={st.sectionTitle}>Recent searches</Text>
                <Pressable onPress={() => saveHistory(() => [])}><Text style={{ color: C.dim, fontWeight: '700' }}>Clear</Text></Pressable>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 18 }}>
                {history.map((q) => (
                  <View key={q} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingLeft: 16, paddingRight: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(247,241,255,0.28)' }}>
                    <Pressable onPressIn={() => expectSearch(q)} onPress={() => pick(q)}><Text style={{ color: C.text, fontWeight: '700', fontSize: 14 }}>{q}</Text></Pressable>
                    <Pressable accessibilityLabel={`Remove ${q}`} hitSlop={8} onPress={() => saveHistory((h) => h.filter((x) => x !== q))}><Icon name="close" size={16} color={C.dim} /></Pressable>
                  </View>
                ))}
              </View>
            </>
          )}
          <Text style={st.sectionTitle}>Browse all</Text>
          <View style={st.genreGrid}>
            {GENRES.map(([name], i) => (
              <Enter key={name} i={i} scale={0.94} style={[st.genreCell, wide && { width: '25%', maxWidth: '25%' }]}>
                <Press onPress={() => { track('search', { kind: 'category', category: name }); setText(name); offer(''); setRoot({ title: `${name} songs`, load: async () => ({ tracks: await categorySongs(name) }) }); }}
                  style={({ hovered }) => [st.genre, hovered && { transform: [{ scale: 1.02 }] }]}>
                  <LinearGradient colors={softPair(name)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <View style={{ position: 'absolute', right: -26, bottom: -26, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.08)' }} />
                  <Text style={st.genreText}>{name}</Text>
                </Press>
              </Enter>
            ))}
          </View>
        </ScrollView>
      )}
      <Glass style={[st.searchBox, wide && { right: undefined, width: 560 }]}>
        <Icon name="search" size={22} color={C.text} />
        <TextInput value={text} onSubmitEditing={() => pick(text)}
          onChangeText={(v) => { setText(v); setRoot(null); offer(v); }}
          placeholder="What do you want to play?" placeholderTextColor={C.dim} returnKeyType="search" style={st.input} ref={searchInput} />
        {!!text && <IconBtn name="close" label="Clear search" size={22} color={C.text} onPress={() => { setText(''); offer(''); setRoot(null); }} />}
        {HEARS && (
          <Press depth={0.9} accessibilityRole="button" accessibilityLabel="Search by voice" onPress={() => { Keyboard.dismiss(); openVoice(); }}
            style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: C.amber, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="mic" size={22} color={C.onAmber} />
          </Press>
        )}
      </Glass>
    </View>
  );
});
/** How much of the top of the page the floating search field covers. */
const FIELD = 84;

/* ---------- Library ---------- */
const LibraryTab = memo(function LibraryTab({ lib, go }: { lib: Lib; go: (n: Partial<Nav>) => void }) {
  const saved = useSaved();
  const setLib = (l: Lib) => go({ lib: l });
  const wide = useWide();
  const favs = usePick((s) => s.favs), queue = usePick((s) => (lib === 'queue' ? s.queue : NO_SONGS));
  const many = lib === 'favorites' ? favs.length : saved.length;
  const root = useMemo<Page | null>(() => {
    if (lib === 'stats') return null;
    if (lib === 'favorites') return { title: 'Liked Songs', keep: lib, load: async () => ({ tracks: [...favs].reverse() }) };
    if (lib === 'downloads') return { title: 'Downloads', keep: lib, header: <DownloadsHead onFind={() => go({ tab: 'search', free: Date.now() })} />, load: async () => ({ tracks: saved }) };
    if (lib === 'queue') return { title: 'Queue', keep: lib, load: async () => ({ tracks: queue }) };
    if (lib === 'playlists') return { title: 'Playlists', live: true, keep: lib, header: <NewPlaylistBox />, load: async () => ({ playlists: getPlaylists().map((p) => ({ id: 'local:' + p.id, title: p.name, note: `${p.tracks.length} ${p.tracks.length === 1 ? 'song' : 'songs'}` })) }) };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the queue only matters to its own page
  }, [lib, favs, queue, saved]);
  return (
    <View style={{ flex: 1 }}>
      <Text style={[st.pageTitle, wide && { paddingTop: 28 }]}>{!wide && inLibrary(lib) ? 'Your Library' : lib === 'queue' ? 'Queue' : LIBS.find(([k]) => k === lib)?.[1]}</Text>
      {(lib === 'favorites' || lib === 'downloads') && many > 0 && wide && <Text style={st.howMany}>{songsIn(many)}</Text>}
      {!wide && inLibrary(lib) && <Pills items={LIBS.filter(([k]) => inLibrary(k))} value={lib} onChange={setLib} />}
      {(lib === 'favorites' || lib === 'downloads') && many > 0 && !wide && <Text style={st.howMany}>{songsIn(many)}</Text>}
      {lib === 'stats' ? <StatsScreen /> : (
        <Browser root={root} empty={<EmptyState icon="library-outline" title="Nothing here yet" text="Songs you like or queue will show up here." />} />
      )}
    </View>
  );
});
const NO_SONGS: Track[] = [];
const songsIn = (n: number) => `${n.toLocaleString()} ${n === 1 ? 'song' : 'songs'}`;

/* ---------- Chrome: sidebar, top bar, tabs ---------- */
/** Where each of a few buttons is, for the highlight that glides between them. */
function usePlaces() {
  const [at, setAt] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const put = (k: string) => (e: LayoutChangeEvent) => {
    const { x, y, width: w, height: h } = e.nativeEvent.layout;
    setAt((all) => (all[k]?.x === x && all[k]?.y === y && all[k]?.w === w && all[k]?.h === h ? all : { ...all, [k]: { x, y, w, h } }));
  };
  return [at, put] as const;
}

function Sidebar({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void }) {
  const items: { label: string; icon: IconName; on: boolean; press: () => void }[] = [
    { label: 'Home', icon: 'home-outline', on: nav.tab === 'home', press: () => go({ tab: 'home' }) },
    { label: 'Search', icon: 'search-outline', on: nav.tab === 'search', press: () => go({ tab: 'search' }) },
    { label: 'Liked', icon: 'heart-outline', on: nav.tab === 'library' && nav.lib === 'favorites', press: () => go({ tab: 'library', lib: 'favorites' }) },
    { label: 'Playlists', icon: 'albums-outline', on: nav.tab === 'library' && nav.lib === 'playlists', press: () => go({ tab: 'library', lib: 'playlists' }) },
    { label: 'Downloads', icon: 'download-outline', on: nav.tab === 'library' && nav.lib === 'downloads', press: () => go({ tab: 'library', lib: 'downloads' }) },
    { label: 'Stats', icon: 'stats-chart-outline', on: nav.tab === 'library' && nav.lib === 'stats', press: () => go({ tab: 'library', lib: 'stats' }) },
    { label: 'Settings', icon: 'settings-outline', on: nav.tab === 'settings', press: () => go({ tab: 'settings' }) },
  ];
  const [at, put] = usePlaces();
  const { height } = useWindowDimensions(), low = height < 700; // no room for the names too
  const floor = useFloor(), spot = at[items.find((it) => it.on)?.label ?? ''];
  return (
    <Glass style={{ width: 92, marginTop: 16, marginBottom: floor, borderRadius: 38, alignItems: 'center', paddingTop: low ? 14 : 20, paddingBottom: 16, gap: low ? 6 : 12 }}>
      <AppMark size={low ? 32 : 40} style={{ marginBottom: low ? 4 : 10 }} />
      <Glide at={spot && { x: spot.x + (spot.w - 56) / 2, y: spot.y, w: 56, h: 34 }} style={{ borderRadius: 17, backgroundColor: C.amber }} />
      {items.map((it) => (
        // Settings hangs from the bottom: when that moves it is measured again
        <Press key={it.label === 'Settings' ? `${height} ${floor}` : it.label} depth={0.92} accessibilityRole="button" accessibilityLabel={it.label} aria-current={it.on ? 'page' : undefined} onPress={it.press} onLayout={put(it.label)}
          style={{ ...(it.label === 'Settings' && { marginTop: 'auto' }), width: 84, alignItems: 'center', gap: 4 }}>
          {({ hovered }: any) => (
            <>
              <View style={{ width: 56, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: hovered && !it.on ? 'rgba(247,241,255,0.12)' : 'transparent' }}><Icon name={it.icon} size={22} color={it.on ? C.onAmber : C.text} /></View>
              {!low && <Text style={{ color: C.text, fontSize: 12, fontWeight: '600' }}>{it.label}</Text>}
            </>
          )}
        </Press>
      ))}
    </Glass>
  );
}

/** Keeps everything clear of the status bar, the camera cut-out and the gesture bar (Android draws the app behind them). */
function Screen({ children, style }: { children: React.ReactNode; style?: object }) {
  const i = useSafeAreaInsets();
  return <View style={[{ flex: 1, backgroundColor: C.bg, paddingTop: i.top, paddingBottom: i.bottom, paddingLeft: i.left, paddingRight: i.right }, style]}><Aurora />{children}</View>;
}

/** Phone: the menu button, floating over the page. The search page has its field there, so the menu is only swiped open on it. */
function MenuButton({ nav, go, open, setOpen }: { open: boolean; setOpen: (value: boolean) => void; nav: Nav; go: (n: Partial<Nav>) => void }) {
  const { auth } = useAuth();
  const favs = usePick((s) => s.favs);
  const saved = useSaved();

  const page = (label: string, icon: IconName, lib: Lib, note?: string): MenuItem => ({ label, icon, note, on: nav.tab === 'library' && nav.lib === lib, press: () => go({ tab: 'library', lib }) });
  return (
    <>
      {nav.tab !== 'search' && (
        <Press depth={0.9} accessibilityRole="button" accessibilityLabel="Menu" onPress={() => setOpen(true)} style={[glass, st.menu]}><Icon name="menu-outline" size={24} color={C.text} /></Press>
      )}
      <SideMenu visible={open} onClose={() => setOpen(false)} name={userLabel(auth?.user)} version={appVersion}
        items={[
          page('Liked songs', 'heart-outline', 'favorites', favs.length ? String(favs.length) : undefined),
          page('Playlists', 'albums-outline', 'playlists'),
          page('Downloads', 'download-outline', 'downloads', saved.length ? String(saved.length) : undefined),
          page('Queue', 'list', 'queue'),
          page('Your stats', 'stats-chart-outline', 'stats'),
        ]}
        foot={[{ label: 'Settings', icon: 'settings-outline', on: nav.tab === 'settings', press: () => go({ tab: 'settings' }) }]} />
    </>
  );
}

function BottomTabs({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void }) {
  const tabs: [Tab, string, IconName, IconName][] = [
    ['home', 'Home', 'home-outline', 'home'], ['search', 'Search', 'search-outline', 'search'], ['library', 'Library', 'library-outline', 'library'],
  ];
  const [at, put] = usePlaces();
  const here = (k: Tab) => nav.tab === k && (k !== 'library' || inLibrary(nav.lib)), spot = at[tabs.find(([k]) => here(k))?.[0] ?? ''];
  return (
    <Glass style={st.tabs}>
      <Glide at={spot && { x: spot.x + (spot.w - 60) / 2, y: spot.y, w: 60, h: 32 }} style={{ borderRadius: 16, backgroundColor: C.amber }} />
      {tabs.map(([k, label, off, on]) => {
        const active = here(k);
        return (
          <Press key={k} depth={0.92} onLayout={put(k)} onPress={() => {
            if (active && k === 'home') homePage.current?.scrollTo({ y: 0, animated: true });
            else if (active && k === 'search') searchInput.current?.focus();
            else go(k === 'library' && !inLibrary(nav.lib) ? { tab: k, lib: 'favorites' } : { tab: k });
          }} onLongPress={k === 'search' && HEARS ? () => openVoice() : undefined} style={st.tab}>
            <View style={{ height: 32, justifyContent: 'center' }}><Icon name={active ? on : off} size={22} color={active ? C.onAmber : C.text} /></View>
            <Text style={{ color: C.text, fontSize: 12, marginTop: 4, fontWeight: '600' }}>{label}</Text>
          </Press>
        );
      })}
    </Glass>
  );
}

/** The colour of the song playing, at the top of the page. */
function Glow() {
  const glow = usePick((s) => (s.current ? tint(s.current.title) : '#1B0F26'));
  return <Melt colors={[glow + '38', glow + '00']} style={st.mainGlow} />;
}

function Shell() {
  // undefined = still loading, null = first launch (ask for tastes)
  const [prefs, setPrefs] = useState<Prefs | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  useEffect(() => { void showPrefs(setPrefs); }, []);
  const onEditTastes = useCallback(() => setEditing(true), []);
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const swipe = useMemo(() => menuSwipe(true, () => setOpen(true)), []);
  const [nav, setNav] = useState<Nav>({ tab: 'home', lib: 'favorites' });
  const { navReq, clearNav, lyricsOpen, setLyricsOpen, queueOpen, setQueueOpen } = useStore('navReq', 'clearNav', 'lyricsOpen', 'setLyricsOpen', 'queueOpen', 'setQueueOpen');
  const [help, setHelp] = useState(false), [bug, setBug] = useState(false), [get, setGet] = useState(askedForApp);
  const onGet = useCallback(() => setGet(true), []);
  useEffect(() => after(5000, startBugs), []); // what broke last time is sent once this start is over
  const navRef = useRef(nav); navRef.current = nav;
  const go = useCallback((n: Partial<Nav>) => {
    const from = navRef.current;
    const to = { ...from, ...n };
    if (to.tab !== from.tab || (to.tab === 'library' && to.lib !== from.lib)) pushBack(() => setNav(from));
    navRef.current = to;
    setNav(to);
    setLyricsOpen(false);
    setVideoOpen(false);
  }, [setLyricsOpen]);
  const videoOpen = useVideoOpen(), floor = useFloor(), bigPlayer = useFull();
  useKeys((key) => {
    const a = actFor(key);
    if (!a || prefs === null || editing) return false; // the taste page has its own text boxes and nothing to play
    if (help) { setHelp(false); return true; }
    const store = peek();
    if (playerAct(a, store)) return true;
    if (a === 'help') setHelp(true);
    else if (a === 'home') go({ tab: 'home' });
    else if (a === 'liked') go({ tab: 'library', lib: 'favorites' });
    else if (a === 'playlists') go({ tab: 'library', lib: 'playlists' });
    else if (a === 'search') { setPlayerOpen(false); go({ tab: 'search' }); setTimeout(() => searchInput.current?.focus(), 60); }
    else if (a === 'talk') { if (HEARS) { setPlayerOpen(false); openVoice(); } }
    else if (a === 'lyrics') { if (store.current) store.setLyricsOpen(!store.lyricsOpen); }
    else if (a === 'full') { if (!store.current) return false; if (wide) openFull(() => store.setLyricsOpen(false)); else setPlayerOpen(true); }
    else if (a === 'queue') { if (wide) store.setQueueOpen(!store.queueOpen); else { setPlayerOpen(false); go({ tab: 'library', lib: 'queue' }); } }
    else if (a === 'video') {
      if (!store.hasVideo) return true;
      if (!store.videoOn && !wide) setPlayerOpen(true);
      store.showVideo(!store.videoOn);
    } else if (a === 'close') {
      if (videoOpen) setVideoOpen(false);
      else if (store.lyricsOpen) store.setLyricsOpen(false);
      else if (wide && store.queueOpen) store.setQueueOpen(false);
      else return false;
    }
    return true;
  });
  // Opened from a shortcut on the app's icon: waits for the page, or for the song left from last time.
  const [door, setDoor] = useState<Door | null>(null);
  const song = usePick((s) => !!s.current);
  useDoor(setDoor);
  useEffect(() => {
    if (!door || prefs === undefined || (door === 'play' && !song)) return;
    return after(0, () => {
      setDoor(null);
      if (door !== 'play') press(door === 'search' ? 'ctrl+k' : '3');
      else if (!peek().playing) peek().togglePlay();
    });
  }, [door, prefs, song]);
  // On the lyrics page the player bar fades out after a few seconds without input and returns on movement.
  const [idle, setIdle] = useState(false);
  const [lyricsFull, setLyricsFull] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  useEffect(() => { AsyncStorage.getItem('mujik.sidebar').then((v) => v === '1' && setSideCollapsed(true)); }, []);
  const toggleSide = () => setSideCollapsed((c) => { AsyncStorage.setItem('mujik.sidebar', c ? '0' : '1'); return !c; });
  const full = lyricsOpen && lyricsFull;
  const toggleFull = () => {
    const next = !lyricsFull;
    setLyricsFull(next);
    if (typeof document === 'undefined') return;
    if (next) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };
  useEffect(() => { if (!lyricsOpen && lyricsFull) toggleFull(); }, [lyricsOpen]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFs = () => { if (!document.fullscreenElement) setLyricsFull(false); }; // Esc leaves browser fullscreen
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  useEffect(() => {
    setIdle(false);
    if (!full || typeof document === 'undefined') return;
    let timer: any;
    const wake = () => { setIdle(false); clearTimeout(timer); timer = setTimeout(() => setIdle(true), 4000); };
    wake();
    const evs = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'wheel'];
    evs.forEach((e) => document.addEventListener(e, wake));
    return () => { clearTimeout(timer); evs.forEach((e) => document.removeEventListener(e, wake)); };
  }, [full]);
  // One URL, many tabs: report each tab as its own page view.
  useEffect(() => { startAnalytics(); }, []);
  useEffect(() => { const at = nav.tab === 'library' ? `/library/${nav.lib}` : `/${nav.tab}`; screen(at); note(`page ${at}`); }, [nav.tab, nav.lib]);
  useEffect(() => {
    if (!navReq) return;
    if (navReq.kind === 'queue') { setQueueOpen(true); clearNav(); }
    else go({ tab: 'search' });
  }, [navReq]);
  const main = (
    <View {...(!wide && !open ? swipe : {})} style={st.main}>
      {/* the lyrics and the video take the page's place */}
      <View style={[{ flex: 1 }, wide && ({ transition: 'opacity 0.3s', opacity: lyricsOpen || videoOpen ? 0 : 1 } as object)]}>
        {/* keep tabs mounted so results survive tab switches */}
        <Pane on={nav.tab === 'home'}><HomeTab go={go} prefs={prefs ?? NO_PREFS} onEdit={onEditTastes} onGet={onGet} /></Pane>
        <Pane on={nav.tab === 'search'}><SearchTab free={nav.free} /></Pane>
        <Pane on={nav.tab === 'library'}><LibraryTab lib={nav.lib} go={go} /></Pane>
        {nav.tab === 'settings' && <Enter y={16} ms={300} style={{ flex: 1 }}><Settings version={appVersion} wide={wide} notify={(m) => peek().notify(m)} onEditTastes={onEditTastes} onShortcuts={() => setHelp(true)} onBug={() => setBug(true)} onGet={onGet} /></Enter>}
      </View>
      {!wide && <MenuButton open={open} setOpen={setOpen} nav={nav} go={go} />}
      <Show on={lyricsOpen && wide && !lyricsFull} y={36} ms={380} style={[StyleSheet.absoluteFill, { zIndex: 5, top: 16, bottom: floor, right: 16 }]}><LyricsView onClose={() => setLyricsOpen(false)} fullscreen={false} onToggleFull={toggleFull} /></Show>
      {/* only fades: the video is put where this page says it is */}
      {videoOpen && wide && <Enter y={0} style={[StyleSheet.absoluteFill, { zIndex: 6, top: 16, bottom: floor, right: 16 }]}><VideoScreen /></Enter>}
    </View>
  );

  const finish = (p: Prefs) => { setPrefs(p); savePrefs(p); setEditing(false); };
  if (prefs === undefined) return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}><Loader size={40} /></View>;
  if (prefs === null || editing) {
    return (
      <Screen>
        <StatusBar style="light" />
        <Onboarding initial={prefs} first={prefs === null} onDone={finish} onSkip={() => finish({ languages: [], genres: [], artists: [] })} onBack={() => { if (prefs === null) void signOut(); else setEditing(false); }} />
        {get && <GetApp onClose={() => setGet(false)} />}
      </Screen>
    );
  }

  return (
    <Screen style={{ userSelect: 'none' } as object}>
      <StatusBar style="light" />
      <Glow />
      {/* the players and the tabs float over the page, which runs on behind them (see useFloor) */}
      {wide ? (
        <View style={[{ flex: 1 }, bigPlayer && ({ visibility: 'hidden' } as object)]}>
          <View style={{ flex: 1, flexDirection: 'row', gap: 10, paddingLeft: 16, minHeight: 0 }}>
            <Sidebar nav={nav} go={go} />
            {main}
            <Show on={queueOpen} x={60} style={{ flexDirection: 'row' }}><QueuePanel /></Show>
          </View>
          {full && <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}><LyricsView onClose={() => setLyricsOpen(false)} fullscreen onToggleFull={toggleFull} /></View>}
          {/* the bar only hides (after inactivity) while the lyrics are full screen */}
          <View pointerEvents="box-none" onLayout={(e) => setFloor(e.nativeEvent.layout.height + 32)}
            style={{ position: 'absolute', left: 16, right: 16, bottom: 16, zIndex: 10, transition: 'opacity 0.4s', ...(full && idle ? { opacity: 0, pointerEvents: 'none' } : null) } as object}>{!full && <RemoteBar />}<PlayBar /></View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {main}
          <View pointerEvents="box-none" onLayout={(e) => setFloor(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
            <RemoteBar />
            <MiniPlayer />
            <BottomTabs nav={nav} go={go} />
          </View>
        </View>
      )}
      {wide && bigPlayer && <FullPlayer />}
      {!wide && <PlayerSheet />}
      {!wide && <LyricsModal visible={lyricsOpen} onClose={() => setLyricsOpen(false)} />}
      <SentSong />
      <VoiceScreen />
      {help && <ShortcutsHelp touch={!wide} onClose={() => setHelp(false)} />}
      {bug && <ReportBug onClose={() => setBug(false)} notify={(m) => peek().notify(m)} />}
      {get && <GetApp onClose={() => setGet(false)} />}
    </Screen>
  );
}

/** Everything below the sign-in screen is remounted for each listener, so one listener never sees another's data. */
function AuthGate() {
  const { auth, ready } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!auth) return isTV ? <TVLogin /> : <Login />;
  return <StoreProvider key={auth.user.id}><ConnectProvider>{isTV ? <TVShell /> : <Shell />}<AutoUpdate /></ConnectProvider></StoreProvider>;
}

export default function App() {
  const [fontsReady] = useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });
  if (!fontsReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  // The player goes first so the screens are drawn over it: Android doesn't reliably fade a WebView, and YouTube's messages can show through.
  return <SafeAreaProvider onTouchStart={touched}><Safe><AuthGate /><Legal /></Safe><YouTubeHost /><Intro /></SafeAreaProvider>;
}

const st = StyleSheet.create({
  main: { flex: 1, overflow: 'hidden', minHeight: 0 },
  mainGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 460 },
  menu: { position: 'absolute', right: 14, top: 12, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  greet: { color: C.text, fontSize: 36, lineHeight: 44, fontFamily: F.display, letterSpacing: -1 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 13 },
  cta: { alignSelf: 'center', backgroundColor: C.text, borderRadius: 16, paddingHorizontal: 22, paddingVertical: 12, marginTop: 30 },
  searchBox: { position: 'absolute', left: 14, right: 14, top: 14, height: 60, borderRadius: 30, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 20, paddingRight: 8 },
  input: { flex: 1, minWidth: 0, color: '#F7F1FF', fontSize: 17, fontWeight: '500', height: '100%', outlineStyle: 'none' } as object,
  sectionTitle: { color: C.text, fontSize: 23, fontFamily: F.displayB, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 10 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  genreCell: { width: '50%', padding: 4, minWidth: 150, flexGrow: 1, maxWidth: '50%' },
  genre: { height: 104, borderRadius: 28, padding: 14, overflow: 'hidden' },
  genreText: { color: '#F7F1FF', fontSize: 21, fontFamily: F.display, letterSpacing: -0.5 },
  genreIcon: { position: 'absolute', right: -6, bottom: -6, transform: [{ rotate: '22deg' }] },
  howMany: { color: C.dim, fontSize: 14, fontWeight: '600', paddingHorizontal: 18, paddingTop: 4, paddingBottom: 6 },
  pageTitle: { color: C.text, fontSize: 34, fontFamily: F.display, paddingHorizontal: 18, paddingTop: 14, letterSpacing: -0.6 },
  tabs: { flexDirection: 'row', alignItems: 'center', height: 74, marginHorizontal: 14, marginBottom: 14, paddingHorizontal: 10, borderRadius: 37 },
  tab: { flex: 1, alignItems: 'center' },
});
