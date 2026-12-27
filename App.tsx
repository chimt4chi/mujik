import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, LayoutChangeEvent, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AutoUpdate, checkNow, updateLabel } from './src/updates';
import { Login } from './src/Login';
import { signOut, useAuth, userLabel } from './src/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import { BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque';
import { Ionicons } from '@expo/vector-icons';
import { Icon } from './src/icon';
import { HomeGhost, Loader } from './src/loading';
import { Intro } from './src/Intro';
import { Enter, Glide, Melt, Pane, Press, Show } from './src/motion';
import { pushBack } from './src/back';
import { actFor, playerAct, press, useKeys } from './src/shortcuts';
import { Door, useDoor } from './src/door';
import { SentSong } from './src/SentSong';
import { Legal, openLegal } from './src/Legal';
import { ShortcutsHelp } from './src/ShortcutsHelp';
import { VoiceScreen } from './src/VoiceScreen';
import { HEARS } from './src/ears';
import { openVoice } from './src/voice';
import { MenuItem, SideMenu } from './src/SideMenu';
import { touched } from './src/attention';
import { after } from './src/timers';
import { VideoScreen } from './src/VideoScreen';
import { setPlayerOpen, setVideoOpen, setVideosOn, useVideoOpen, useVideosOn } from './src/video';
import { greeting, useBecause, useForYou, useOften, useTasteShelves } from './src/home';
import { isTV } from './src/tv';
import { TVLogin, TVShell } from './src/TVApp';
import { Track, UserError, albumTracks, artistCredits, resolveArtistId, artistPage, audiusTrending, categorySongs, expectSearch, freeSongs, findArtistId, releaseTracks, search, searchAll, suggest, trending } from './src/api';
import { StoreProvider, peek, usePick, useStore } from './src/store';
import { ConnectProvider, RemoteBar } from './src/connect';
import { YouTubeHost } from './src/YouTubeHost';
import { Art, Browser, DownloadsHead, IconBtn, LyricsModal, LyricsView, NewPlaylistBox, QueuePanel, C, F, duskPair, softPair, Card, EmptyState, GreenPlay, IconName, Page, PlayBar, Pill, QuickPick, Shelf, tint, Toggle, useWide, AppMark, Signature } from './src/ui';
import { MiniPlayer, PlayerSheet } from './src/player';
import { useSaved } from './src/saved';
import { ReportBug, Safe } from './src/ReportBug';
import { startBugs } from './src/bugs';
import { note } from './src/log';
import { StatsScreen } from './src/StatsScreen';
import { GetApp, GetAppPill, askedForApp } from './src/GetApp';
import { Onboarding } from './src/Onboarding';
import { getPlaylists, usePlaylists } from './src/playlists';
import { Prefs, savePrefs, showPrefs } from './src/prefs';
import { screen, startAnalytics, track } from './src/analytics';

/** The search page's text box, for the shortcut that jumps to it. */
const searchInput = React.createRef<React.ComponentRef<typeof TextInput>>();
const homePage = React.createRef<React.ComponentRef<typeof ScrollView>>();

type Tab = 'home' | 'search' | 'library';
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
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
      {items.map(([k, label]) => <Pill key={k} label={label} active={value === k} onPress={() => onChange(k)} />)}
    </ScrollView>
  );
}

/* ---------- Home ---------- */
const HomeTab = memo(function HomeTab({ go, prefs, onEdit, onGet }: { go: (n: Partial<Nav>) => void; prefs: Prefs; onEdit: () => void; onGet: () => void }) {
  const wide = useWide();
  const { favs, playList } = useStore('favs', 'playList'), idle = usePick((s) => !s.current);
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
  const quick = useMemo(() => [...often, ...favs.slice(-2).reverse(), ...forYou.flatMap((m) => m.tracks.slice(0, 3)), ...(mine ?? []).flatMap((m) => m.tracks.slice(0, 2)), ...favs, ...(ready ? [...auTop, ...lbTop] : [])].filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, 6), [often, favs, forYou, mine, ready, auTop, lbTop]);
  const shelf = (title: string, tracks: Track[]) => tracks.length > 0 && (
    <Shelf title={title}>
      {tracks.map((t, i) => (
        <Card key={t.id + i} title={t.title} sub={t.artist} art={t.art} track={t} onPress={() => playList(tracks, i, true)} />
      ))}
    </Shelf>
  );
  return (
    <ScrollView ref={homePage} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
        <Text style={st.greet}>{greeting()}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <Pressable onPress={onEdit}><Text style={{ color: C.dim, fontWeight: '700' }}>Edit tastes</Text></Pressable>
          {wide && <GetAppPill onPress={onGet} />}
        </View>
      </View>
      {idle && (() => {
        // the song playing is already in the player: the card only suggests something while nothing is loaded
        const from = forYou[0]?.tracks ?? quick, hero = from[0];
        if (!hero) return null;
        const [c1, c2] = softPair(hero.title);
        return (
          <Enter key={hero.id} y={20} ms={460} style={{ marginHorizontal: 16, marginBottom: 14 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {[['Late drive', C.green, '#1A0F14'], ['Rain on glass', C.cardHover, C.text], ['Focus', C.cardHover, C.text], ['Desi indie', '#B79CFF', '#1A0F14'], ['Gym fire', C.cardHover, C.text]].map(([l, bg, fg]) => (
                <Pressable key={l} onPress={() => go({ tab: 'search' })} style={{ paddingHorizontal: 16, paddingVertical: 9, borderRadius: 999, backgroundColor: bg }}><Text style={{ color: fg, fontWeight: '700', fontSize: 14 }}>{l}</Text></Pressable>
              ))}
            </View>
            <LinearGradient colors={[c1, c2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 36, overflow: 'hidden', padding: 22, minHeight: 200 }}>
              <View pointerEvents="none" style={{ position: 'absolute', right: -60, top: -60, width: 230, height: 230, borderRadius: 115, borderWidth: 40, borderColor: 'rgba(255,255,255,0.08)' }} />
              <Text style={{ color: C.amber, fontSize: 12, fontWeight: '800', letterSpacing: 1.4 }}>TONIGHT’S PICK</Text>
              <Text numberOfLines={2} style={{ color: C.text, fontSize: wide ? 48 : 30, fontFamily: F.display, letterSpacing: -1.2, lineHeight: wide ? 50 : 32, marginTop: 36, maxWidth: '75%' }}>{hero.title}</Text>
              <Text numberOfLines={1} style={{ color: 'rgba(247,241,255,0.75)', fontSize: 15, fontWeight: '500', marginTop: 6 }}>{hero.artist}</Text>
              <Press depth={0.88} accessibilityLabel="Play" onPress={() => playList(from, 0, true)} style={{ position: 'absolute', right: 18, bottom: 18, width: 56, height: 56, borderRadius: 28, backgroundColor: '#15101E', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="play" size={24} color={C.amber} />
              </Press>
            </LinearGradient>
          </Enter>
        );
      })()}
      <View style={st.quickGrid}>
        {!ready && quick.length === 0 && [0, 1, 2, 3, 4, 5].map((k) => (
          <View key={k} style={{ width: wide ? '33.333%' : '50%', padding: 4 }}><View style={{ height: 56, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)' }} /></View>
        ))}
        {quick.map((t, i) => (
          <Enter key={t.id} i={i} style={{ width: wide ? '33.333%' : '50%', padding: 4 }}>
            <QuickPick t={t} onPress={() => playList(quick, i, true)} />
          </Enter>
        ))}
      </View>
      {!ready && [0, 1].map((k) => (
        <View key={k} style={{ marginTop: 26 }}>
          <View style={{ width: 200, height: 24, borderRadius: 4, marginLeft: 20, marginBottom: 14, backgroundColor: 'rgba(255,255,255,0.08)' }} />
          <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 20, overflow: 'hidden' }}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => <View key={c} style={{ width: 160, height: 220, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.06)' }} />)}
          </View>
        </View>
      ))}
      {ready && forYou.map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {ready && because.map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {(mine ?? []).map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {ready && shelf('Trending indie tracks', auTop)}
      {ready && shelf('Popular worldwide this week', lbTop)}
      {favs.length > 0 && shelf('Your liked songs', favs)}
      {ready && quick.length === 0 && <HomeGhost />}
      <Press onPress={() => go({ tab: 'search' })} style={st.cta}>
        <Text style={{ color: '#1A0F14', fontWeight: '800' }}>Find something to play</Text>
      </Press>
    </ScrollView>
  );
});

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
      <View style={st.searchBox}>
        <Icon name="search" size={22} color={C.dim} />
        <TextInput value={text} onSubmitEditing={() => pick(text)}
          onChangeText={(v) => { setText(v); setRoot(null); offer(v); }}
          placeholder="What do you want to play?" placeholderTextColor={C.faint} returnKeyType="search" style={st.input} ref={searchInput} />
        {!!text && <Pressable accessibilityLabel="Clear search" hitSlop={8} onPress={() => { setText(''); offer(''); setRoot(null); }}><Icon name="close" size={22} color={C.dim} /></Pressable>}
        {!text && HEARS && <Pressable accessibilityRole="button" accessibilityLabel="Search by voice" hitSlop={10} onPress={() => { Keyboard.dismiss(); openVoice(); }}><Icon name="mic" size={22} color={C.amber} /></Pressable>}
      </View>
      {root?.radio && <Pills items={KINDS} value={kind} onChange={(k) => run(root.title, k)} />}
      {root ? <Browser root={root} /> : text.trim() ? (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 10, paddingBottom: 24, paddingHorizontal: 8 }}>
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
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          {history.length > 0 && (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
                <Text style={st.sectionTitle}>Recent searches</Text>
                <Pressable onPress={() => saveHistory(() => [])}><Text style={{ color: C.dim, fontWeight: '700' }}>Clear</Text></Pressable>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16 }}>
                {history.map((q) => (
                  <View key={q} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 16, paddingRight: 8, paddingVertical: 8, borderRadius: 999, backgroundColor: C.cardHover }}>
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
              <Enter key={name} i={i} scale={0.94} style={st.genreCell}>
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
    </View>
  );
});

/* ---------- Library ---------- */
const LibraryTab = memo(function LibraryTab({ lib, go }: { lib: Lib; go: (n: Partial<Nav>) => void }) {
  const saved = useSaved();
  const setLib = (l: Lib) => go({ lib: l });
  const wide = useWide();
  const favs = usePick((s) => s.favs), queue = usePick((s) => (lib === 'queue' ? s.queue : NO_SONGS));
  const root = useMemo<Page | null>(() => {
    if (lib === 'stats') return null;
    if (lib === 'favorites') return { title: 'Liked Songs', keep: lib, load: async () => ({ tracks: favs }) };
    if (lib === 'downloads') return { title: 'Downloads', keep: lib, header: <DownloadsHead onFind={() => go({ tab: 'search', free: Date.now() })} />, load: async () => ({ tracks: saved }) };
    if (lib === 'queue') return { title: 'Queue', keep: lib, load: async () => ({ tracks: queue }) };
    if (lib === 'playlists') return { title: 'Playlists', live: true, keep: lib, header: <NewPlaylistBox />, load: async () => ({ playlists: getPlaylists().map((p) => ({ id: 'local:' + p.id, title: p.name, note: `${p.tracks.length} ${p.tracks.length === 1 ? 'song' : 'songs'}` })) }) };
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the queue only matters to its own page
  }, [lib, favs, queue, saved]);
  return (
    <View style={{ flex: 1 }}>
      <Text style={[st.pageTitle, wide && { paddingTop: 22 }]}>{!wide && inLibrary(lib) ? 'Your Library' : lib === 'queue' ? 'Queue' : LIBS.find(([k]) => k === lib)?.[1]}</Text>
      {!wide && inLibrary(lib) && <Pills items={LIBS.filter(([k]) => inLibrary(k))} value={lib} onChange={setLib} />}
      {lib === 'stats' ? <StatsScreen /> : (
        <Browser root={root} empty={<EmptyState icon="library-outline" title="Nothing here yet" text="Songs you like or queue will show up here." />} />
      )}
    </View>
  );
});
const NO_SONGS: Track[] = [];

/* ---------- Chrome: sidebar, top bar, tabs ---------- */
function Logo({ compact }: { compact?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: compact ? 'center' : undefined, gap: 10 }}>
      <AppMark size={36} />
      {!compact && <Text style={{ color: C.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.5 }}>Mujik</Text>}
    </View>
  );
}

function NavItem({ icon, active, label, onPress, compact }: { icon: IconName; active: boolean; label: string; onPress: () => void; compact?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[st.navItem, compact && { justifyContent: 'center', paddingHorizontal: 0 }]}>
      {({ hovered }: any) => (
        <>
          <Icon name={icon} size={26} color={active || hovered ? C.text : C.dim} />
          {!compact && <Text style={{ color: active || hovered ? C.text : C.dim, fontSize: 16, fontWeight: '700' }}>{label}</Text>}
        </>
      )}
    </Pressable>
  );
}

/** Where each of a few buttons is, for the highlight that glides between them. */
function usePlaces() {
  const [at, setAt] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({});
  const put = (k: string) => (e: LayoutChangeEvent) => {
    const { x, y, width: w, height: h } = e.nativeEvent.layout;
    setAt((all) => (all[k]?.x === x && all[k]?.y === y && all[k]?.w === w && all[k]?.h === h ? all : { ...all, [k]: { x, y, w, h } }));
  };
  return [at, put] as const;
}

function Sidebar({ nav, go, onShortcuts, onBug, onGet }: { nav: Nav; go: (n: Partial<Nav>) => void; onShortcuts: () => void; onBug: () => void; onGet: () => void; collapsed?: boolean; onToggle?: () => void }) {
  const items: { label: string; icon: IconName; on: boolean; press: () => void }[] = [
    { label: 'Home', icon: 'home-outline', on: nav.tab === 'home', press: () => go({ tab: 'home' }) },
    { label: 'Search', icon: 'search-outline', on: nav.tab === 'search', press: () => go({ tab: 'search' }) },
    { label: 'Liked', icon: 'heart-outline', on: nav.tab === 'library' && nav.lib === 'favorites', press: () => go({ tab: 'library', lib: 'favorites' }) },
    { label: 'Playlists', icon: 'albums-outline', on: nav.tab === 'library' && nav.lib === 'playlists', press: () => go({ tab: 'library', lib: 'playlists' }) },
    { label: 'Downloads', icon: 'download-outline', on: nav.tab === 'library' && nav.lib === 'downloads', press: () => go({ tab: 'library', lib: 'downloads' }) },
    { label: 'Stats', icon: 'stats-chart-outline', on: nav.tab === 'library' && nav.lib === 'stats', press: () => go({ tab: 'library', lib: 'stats' }) },
  ];
  const [at, put] = usePlaces();
  return (
    <View style={{ width: 88, alignItems: 'center', paddingTop: 12, gap: 6 }}>
      <AppMark size={48} style={{ marginBottom: 20 }} />
      <Glide at={at[items.find((it) => it.on)?.label ?? '']} style={{ borderRadius: 22, backgroundColor: C.cardHover }} />
      {items.map((it) => (
        <Press key={it.label} depth={0.92} accessibilityLabel={it.label} onPress={it.press} onLayout={put(it.label)}
          style={({ hovered }) => ({ width: 66, paddingTop: 11, paddingBottom: 8, borderRadius: 22, alignItems: 'center', gap: 4, backgroundColor: hovered && !it.on ? 'rgba(247,241,255,0.06)' : 'transparent' })}>
          <Icon name={it.icon} size={24} color={it.on ? C.amber : C.dim} />
          <Text style={{ color: it.on ? C.amber : C.dim, fontSize: 11, fontWeight: '700' }}>{it.label}</Text>
        </Press>
      ))}
      <View style={{ flex: 1 }} />
      <AccountButton onShortcuts={onShortcuts} onBug={onBug} onGet={onGet} />
    </View>
  );
}

/** Keeps everything clear of the status bar, the camera cut-out and the gesture bar (Android draws the app behind them). */
function Screen({ children, style }: { children: React.ReactNode; style?: object }) {
  const i = useSafeAreaInsets();
  return <View style={[{ flex: 1, backgroundColor: C.bg, paddingTop: i.top, paddingBottom: i.bottom, paddingLeft: i.left, paddingRight: i.right }, style]}>{children}</View>;
}

/** Phone: the menu button and the logo. */
function TopBar({ nav, go, onEditTastes, onShortcuts, onBug, onGet }: { nav: Nav; go: (n: Partial<Nav>) => void; onEditTastes: () => void; onShortcuts: () => void; onBug: () => void; onGet: () => void }) {
  const { auth } = useAuth();
  const { notify, favs } = useStore('notify', 'favs');
  const saved = useSaved();
  const videos = useVideosOn();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const page = (label: string, icon: IconName, lib: Lib, note?: string): MenuItem => ({ label, icon, note, on: nav.tab === 'library' && nav.lib === lib, press: () => go({ tab: 'library', lib }) });
  const check = async () => { setChecking(true); const m = await checkNow(); setChecking(false); setOpen(false); notify(m); };
  return (
    <View style={st.topBar}>
      <IconBtn name="menu-outline" label="Menu" size={26} color={C.text} onPress={() => setOpen(true)} />
      <Logo />
      <View style={{ flex: 1 }} />
      <GetAppPill onPress={onGet} />
      <SideMenu visible={open} onClose={() => setOpen(false)} name={userLabel(auth?.user)} version={`${appVersion} · ${updateLabel()}`}
        items={[
          page('Liked songs', 'heart-outline', 'favorites', favs.length ? String(favs.length) : undefined),
          page('Playlists', 'albums-outline', 'playlists'),
          page('Downloads', 'download-outline', 'downloads', saved.length ? String(saved.length) : undefined),
          page('Queue', 'list', 'queue'),
          page('Your stats', 'stats-chart-outline', 'stats'),
          { label: 'Edit tastes', icon: 'options-outline', press: onEditTastes },
          { label: 'Music videos', icon: 'videocam-outline', toggle: videos, stay: true, press: () => setVideosOn(!videos) },
          { label: 'Shortcuts', icon: 'flash-outline', press: onShortcuts },
          { label: 'Report a bug', icon: 'flag-outline', press: onBug },
          { label: 'Disclaimer', icon: 'information-circle-outline', press: openLegal },
        ]}
        foot={[
          ...(Platform.OS === 'web' ? [{ label: 'Get the app', icon: 'cloud-download-outline' as const, press: onGet }] : []),
          ...(Platform.OS !== 'web' ? [{ label: checking ? 'Checking…' : 'Check for updates', icon: 'cloud-download-outline' as const, stay: true, press: () => { if (!checking) void check(); } }] : []),
          { label: 'Sign out', icon: 'log-out-outline', press: () => { void signOut(); } },
        ]} />
    </View>
  );
}

/** Desktop: the account, at the foot of the left rail. */
function AccountButton({ onShortcuts, onBug, onGet }: { onShortcuts: () => void; onBug: () => void; onGet: () => void }) {
  const insets = useSafeAreaInsets();
  const { auth } = useAuth();
  const [open, setOpen] = useState(false);
  const who = userLabel(auth?.user);
  const { notify } = useStore('notify');
  const videos = useVideosOn();
  const [checking, setChecking] = useState(false);
  return (
    <View style={{ alignItems: 'center', paddingBottom: 12 }}>
      <Pressable onPress={() => setOpen(true)} accessibilityLabel="Account" style={{ alignItems: 'center', gap: 6 }}>
        <View style={st.avatar}><Text style={{ color: '#1A0F14', fontWeight: '800' }}>{(who[0] || 'M').toUpperCase()}</Text></View>
        <Text numberOfLines={1} style={{ color: C.dim, fontSize: 11, fontWeight: '700', maxWidth: 80 }}>{who}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'flex-start', justifyContent: 'flex-end', padding: 12, paddingTop: insets.top + 12 }}>
          <Enter y={18} scale={0.95} ms={280}>
          <Pressable onPress={() => {}} style={{ width: 280, backgroundColor: '#2B2142', borderRadius: 24, overflow: 'hidden' }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' }}>
              <Text style={{ color: C.dim, fontSize: 12 }}>Signed in as</Text>
              <Text numberOfLines={1} style={{ color: C.text, fontSize: 15, fontWeight: '700', marginTop: 2 }}>{who}</Text>
              <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>Mujik {appVersion} · {updateLabel()}</Text>
            </View>
            {Platform.OS === 'web' && (
              <Pressable onPress={() => { setOpen(false); onGet(); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
                <Icon name="cloud-download-outline" size={20} color={C.dim} />
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Get the app</Text>
              </Pressable>
            )}
            {Platform.OS !== 'web' && (
              <Pressable disabled={checking} onPress={async () => { setChecking(true); const m = await checkNow(); setChecking(false); setOpen(false); notify(m); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
                <Icon name="cloud-download-outline" size={20} color={C.dim} />
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{checking ? 'Checking…' : 'Check for updates'}</Text>
              </Pressable>
            )}
            <Pressable accessibilityRole="switch" aria-checked={videos} accessibilityLabel="Music videos" onPress={() => setVideosOn(!videos)} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Icon name="videocam-outline" size={20} color={C.dim} />
              <Text style={{ flex: 1, color: C.text, fontSize: 15, fontWeight: '600' }}>Music videos</Text>
              <Toggle on={videos} />
            </Pressable>
            <Pressable onPress={() => { setOpen(false); onShortcuts(); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Icon name="keypad-outline" size={20} color={C.dim} />
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Keyboard shortcuts</Text>
            </Pressable>
            <Pressable onPress={() => { setOpen(false); onBug(); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Icon name="flag-outline" size={20} color={C.dim} />
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Report a bug</Text>
            </Pressable>
            <Pressable onPress={() => { setOpen(false); openLegal(); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Icon name="information-circle-outline" size={20} color={C.dim} />
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Disclaimer</Text>
            </Pressable>
            <Pressable onPress={() => { setOpen(false); void signOut(); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Icon name="log-out-outline" size={20} color={C.dim} />
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Sign out</Text>
            </Pressable>
            <Signature style={{ paddingVertical: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.1)' }} />
          </Pressable>
          </Enter>
        </Pressable>
      </Modal>
    </View>
  );
}
function BottomTabs({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void }) {
  const tabs: [Tab, string, IconName, IconName][] = [
    ['home', 'Home', 'home-outline', 'home'], ['search', 'Search', 'search-outline', 'search'], ['library', 'Library', 'library-outline', 'library'],
  ];
  const [at, put] = usePlaces();
  const here = (k: Tab) => nav.tab === k && (k !== 'library' || inLibrary(nav.lib));
  return (
    <View style={st.tabs}>
      <Glide at={at[tabs.find(([k]) => here(k))?.[0] ?? '']} style={{ borderRadius: 26, backgroundColor: 'rgba(255,181,71,0.14)' }} />
      {tabs.map(([k, label, off, on]) => {
        const active = here(k);
        return (
          <Press key={k} depth={0.92} onLayout={put(k)} onPress={() => {
            if (active && k === 'home') homePage.current?.scrollTo({ y: 0, animated: true });
            else if (active && k === 'search') searchInput.current?.focus();
            else go(k === 'library' && !inLibrary(nav.lib) ? { tab: k, lib: 'favorites' } : { tab: k });
          }} onLongPress={k === 'search' && HEARS ? () => openVoice() : undefined} style={st.tab}>
            <Icon name={active ? on : off} size={23} color={active ? C.amber : C.dim} />
            <Text style={{ color: active ? C.amber : C.dim, fontSize: 11, marginTop: 2, fontWeight: '700' }}>{label}</Text>
          </Press>
        );
      })}
    </View>
  );
}

/** The colour of the song playing, at the top of the page. */
function Glow() {
  const glow = usePick((s) => (s.current ? tint(s.current.title) : '#5B3A8C'));
  return <Melt colors={[glow + '40', 'rgba(21,16,30,0)']} style={st.mainGlow} />;
}

function Shell() {
  // undefined = still loading, null = first launch (ask for tastes)
  const [prefs, setPrefs] = useState<Prefs | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  useEffect(() => { void showPrefs(setPrefs); }, []);
  const onEditTastes = useCallback(() => setEditing(true), []);
  const wide = useWide();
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
  const videoOpen = useVideoOpen();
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
    <View style={[st.main, !wide && { borderRadius: 0 }]}>
      <Glow />
      {!wide && <TopBar nav={nav} go={go} onEditTastes={onEditTastes} onShortcuts={() => setHelp(true)} onBug={() => setBug(true)} onGet={onGet} />}
      <View style={{ flex: 1 }}>
        {/* keep tabs mounted so results survive tab switches */}
        <Pane on={nav.tab === 'home'}><HomeTab go={go} prefs={prefs ?? NO_PREFS} onEdit={onEditTastes} onGet={onGet} /></Pane>
        <Pane on={nav.tab === 'search'}><SearchTab free={nav.free} /></Pane>
        <Pane on={nav.tab === 'library'}><LibraryTab lib={nav.lib} go={go} /></Pane>
      </View>
      <Show on={lyricsOpen && wide && !lyricsFull} y={36} ms={380} style={[StyleSheet.absoluteFill, { zIndex: 5 }]}><LyricsView onClose={() => setLyricsOpen(false)} fullscreen={false} onToggleFull={toggleFull} /></Show>
      {/* only fades: the video is put where this page says it is */}
      {videoOpen && wide && <Enter y={0} style={[StyleSheet.absoluteFill, { zIndex: 6 }]}><VideoScreen /></Enter>}
    </View>
  );

  const finish = (p: Prefs) => { setPrefs(p); savePrefs(p); setEditing(false); };
  if (prefs === undefined) return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}><Loader size={40} /></View>;
  if (prefs === null || editing) {
    return (
      <Screen>
        <StatusBar style="light" />
        <Onboarding initial={prefs} onDone={finish} onSkip={() => finish(prefs || { languages: [], genres: [], artists: [] })} />
        {get && <GetApp onClose={() => setGet(false)} />}
      </Screen>
    );
  }

  return (
    <Screen style={{ userSelect: 'none' } as object}>
      <StatusBar style="light" />
      {wide ? (
        <View style={{ flex: 1, padding: 8, gap: 8 }}>
          <View style={{ flex: 1, flexDirection: 'row', gap: 8, minHeight: 0 }}>
            <Sidebar nav={nav} go={go} onShortcuts={() => setHelp(true)} onBug={() => setBug(true)} onGet={onGet} />
            {main}
            <Show on={queueOpen} x={60} style={{ flexDirection: 'row' }}><QueuePanel /></Show>
          </View>
          {full && <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}><LyricsView onClose={() => setLyricsOpen(false)} fullscreen onToggleFull={toggleFull} /></View>}
          {/* the bar only hides (after inactivity) while the lyrics are full screen */}
          <View style={full
            ? ({ position: 'absolute', left: 8, right: 8, bottom: 8, zIndex: 10, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 8, transition: 'opacity 0.4s', ...(idle ? { opacity: 0, pointerEvents: 'none' } : null) } as object)
            : undefined}>{!full && <RemoteBar />}<PlayBar /></View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {main}
          <RemoteBar />
          <MiniPlayer />
          <BottomTabs nav={nav} go={go} />
        </View>
      )}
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
  main: { flex: 1, backgroundColor: C.panel, borderRadius: 28, overflow: 'hidden', minHeight: 0 },
  mainGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 300 },
  pane: { flex: 1 },
  hidden: { display: 'none' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 8, paddingRight: 16, paddingVertical: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  sidePanel: { backgroundColor: C.panel, borderRadius: 28, padding: 12 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 10, paddingHorizontal: 8 },
  libItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 6 },
  libArt: { width: 48, height: 48, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  greet: { color: C.text, fontSize: 34, fontFamily: F.display, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 14, letterSpacing: -0.7 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  cta: { alignSelf: 'center', backgroundColor: C.text, borderRadius: 24, paddingHorizontal: 22, paddingVertical: 12, marginTop: 30 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#2B2142', borderWidth: 1, borderColor: 'rgba(247,241,255,0.1)', borderRadius: 20, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 18, height: 48, maxWidth: 474 },
  input: { flex: 1, color: '#F7F1FF', fontSize: 16, fontWeight: '500', height: '100%', outlineStyle: 'none' } as object,
  sectionTitle: { color: C.text, fontSize: 24, fontFamily: F.displayB, paddingHorizontal: 20, paddingTop: 20, paddingBottom: 10 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  genreCell: { width: '50%', padding: 4, minWidth: 150, flexGrow: 1, maxWidth: '50%' },
  genre: { height: 104, borderRadius: 28, padding: 14, overflow: 'hidden' },
  genreText: { color: '#F7F1FF', fontSize: 21, fontFamily: F.display, letterSpacing: -0.5 },
  genreIcon: { position: 'absolute', right: -6, bottom: -6, transform: [{ rotate: '22deg' }] },
  pageTitle: { color: C.text, fontSize: 32, fontFamily: F.display, paddingHorizontal: 20, paddingTop: 4, letterSpacing: -0.6 },
  panelCard: { marginHorizontal: 16, marginTop: 16, padding: 20, borderRadius: 28, backgroundColor: C.card },
  label: { color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  field: { color: C.text, fontSize: 16, backgroundColor: '#2B2142', borderRadius: 6, paddingHorizontal: 14, paddingVertical: 12, outlineStyle: 'none' } as object,
  fine: { color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 10 },
  save: { alignSelf: 'flex-start', backgroundColor: C.green, borderRadius: 24, paddingHorizontal: 24, paddingVertical: 12, marginTop: 16 },
  tabs: { flexDirection: 'row', marginHorizontal: 12, marginBottom: 10, padding: 6, gap: 6, borderRadius: 32, backgroundColor: '#2B2142' },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 26 },
});
