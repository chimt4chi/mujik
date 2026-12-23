import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import { pushBack } from './src/back';
import { MenuItem, SideMenu } from './src/SideMenu';
import { VideoScreen } from './src/VideoScreen';
import { setVideoOpen, useVideoOpen } from './src/video';
import { useHistory } from './src/stats';
import { Track, UserError, albumTracks, artistCredits, resolveArtistId, artistPage, audiusTrending, categorySongs, findArtistId, releaseTracks, search, searchAll, songRadio, suggest, tasteSongs, trending } from './src/api';
import { StoreProvider, useStore } from './src/store';
import { ConnectProvider, RemoteBar } from './src/connect';
import { YouTubeHost } from './src/YouTubeHost';
import { Art, Browser, IconBtn, LyricsView, NewPlaylistBox, QueuePanel, C, F, duskPair, softPair, Card, EmptyState, GreenPlay, IconName, Page, PlayBar, Pill, QuickPick, Shelf, tint, useWide } from './src/ui';
import { MiniPlayer, PlayerSheet } from './src/player';
import { StatsScreen } from './src/StatsScreen';
import { Onboarding } from './src/Onboarding';
import { getPlaylists, usePlaylists } from './src/playlists';
import { Prefs, loadPrefs, savePrefs, shelvesFor } from './src/prefs';
import { screen, startAnalytics, track } from './src/analytics';

type Tab = 'home' | 'search' | 'library';
type Lib = 'stats' | 'favorites' | 'queue' | 'playlists';
type Nav = { tab: Tab; lib: Lib };
type Kind = 'all' | 'audius' | 'recording' | 'artist' | 'release-group';

const appVersion = require('./version.json').version as string;
const KINDS: readonly (readonly [Kind, string])[] = [['all', 'All'], ['recording', 'Songs'], ['artist', 'Artists'], ['release-group', 'Albums'], ['audius', 'Free downloads']];
const LIBS: readonly (readonly [Lib, string])[] = [['stats', 'Your stats'], ['favorites', 'Liked Songs'], ['playlists', 'Playlists']];
/** What the phone's Library tab holds; the other pages are opened from the side menu. */
const inLibrary = (l: Lib) => l === 'favorites' || l === 'playlists';
const GENRES: [string, string][] = [
  ['Pop', '#8d67ab'], ['Hip-Hop', '#ba5d07'], ['Electronic', '#0d73ec'], ['Lo-fi', '#477d95'], ['Rock', '#e61e32'], ['Chill', '#1e3264'],
  ['Jazz', '#503750'], ['Classical', '#7d4b32'], ['Workout', '#af2896'], ['Focus', '#006450'], ['R&B', '#dc148c'], ['Indie', '#8c1932'],
];

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

function Pills<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
      {items.map(([k, label]) => <Pill key={k} label={label} active={value === k} onPress={() => onChange(k)} />)}
    </ScrollView>
  );
}

/* ---------- Home ---------- */
type Shelves = { title: string; tracks: Track[] }[];
const HOME_KEY = 'mujik.home';
const homeCache = new Map<string, Shelves>(); // survives tab switches and remounts
/** "Because you played…": songs that go with your latest song and with the one you play most, one shelf each. */
function useBecause(): Shelves {
  const { history, ready } = useHistory();
  const [shelves, setShelves] = useState<Shelves>([]);
  const started = useRef(false);
  useEffect(() => {
    if (!ready || !history.length || started.current) return;
    started.current = true; // once per visit, so the page does not rearrange itself while you listen
    const recent = history.slice(0, 100), plays = new Map<string, number>();
    for (const l of recent) plays.set(l.id, (plays.get(l.id) || 0) + 1);
    const last = recent[0];
    const most = recent.filter((l) => l.id !== last.id && l.artist !== last.artist).sort((a, b) => plays.get(b.id)! - plays.get(a.id)!)[0];
    const heard = new Set(recent.slice(0, 20).map((l) => l.id));
    void Promise.all([last, most].filter(Boolean).map(async (l) => ({
      title: `Because you played ${l.title}`,
      tracks: (await songRadio({ id: l.id, title: l.title, artist: l.artist, album: l.album, art: '', ms: 0 }).catch(() => [] as Track[])).filter((t) => !heard.has(t.id)).slice(0, 15),
    }))).then((r) => setShelves(r.filter((x) => x.tracks.length > 3)));
  }, [ready, history]);
  return shelves;
}

function HomeTab({ go, prefs, onEdit }: { go: (n: Partial<Nav>) => void; prefs: Prefs; onEdit: () => void }) {
  const wide = useWide();
  const store = useStore();
  const { favs, playList, current, playing } = store;
  const [lbTop, setLbTop] = useState<Track[]>([]);
  const [auTop, setAuTop] = useState<Track[]>([]);
  const prefKey = JSON.stringify(prefs);
  const personal = shelvesFor(prefs).length > 0;
  // null = personalised shelves not known yet. Nothing generic is shown meanwhile, so the page never rearranges itself.
  const [mine, setMine] = useState<Shelves | null>(() => (personal ? homeCache.get(prefKey) ?? null : []));
  useEffect(() => {
    let live = true;
    if (!personal) { setMine([]); return; }
    // Last visit's shelves appear instantly, then get replaced once fresh ones arrive.
    if (!homeCache.has(prefKey)) AsyncStorage.getItem(HOME_KEY).then((v) => {
      try { const c = v && JSON.parse(v); if (live && c?.key === prefKey && !homeCache.has(prefKey)) { homeCache.set(prefKey, c.shelves); setMine((m) => m ?? c.shelves); } } catch {}
    });
    else setMine(homeCache.get(prefKey)!);
    Promise.all(shelvesFor(prefs).map(async (sh) => ({ title: sh.title, tracks: await tasteSongs(sh.q).catch(() => [] as Track[]) })))
      .then((r) => {
        const shelves = r.filter((x) => x.tracks.length > 0);
        if (!shelves.length && homeCache.has(prefKey)) return; // offline / server down: keep what we have
        homeCache.set(prefKey, shelves);
        AsyncStorage.setItem(HOME_KEY, JSON.stringify({ key: prefKey, shelves })).catch(() => {});
        if (live) setMine(shelves);
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefKey]);
  const ready = mine !== null;
  const because = useBecause();
  useEffect(() => {
    trending().then(setLbTop).catch(() => {});
    audiusTrending(20).then(setAuTop).catch(() => {});
  }, []);
  const quick = useMemo(() => [...favs, ...(mine ?? []).flatMap((m) => m.tracks.slice(0, 2)), ...(ready ? [...auTop, ...lbTop] : [])].filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, 6), [favs, mine, ready, auTop, lbTop]);
  const shelf = (title: string, tracks: Track[]) => tracks.length > 0 && (
    <Shelf title={title}>
      {tracks.map((t, i) => (
        <Card key={t.id + i} title={t.title} sub={t.artist} art={t.art} track={t} active={current?.id === t.id} onPress={() => playList(tracks, i)} />
      ))}
    </Shelf>
  );
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 }}>
        <Text style={st.greet}>{greeting()}</Text>
        <Pressable onPress={onEdit}><Text style={{ color: C.dim, fontWeight: '700' }}>Edit tastes</Text></Pressable>
      </View>
      {(() => {
        // the song playing is already in the player: the card only suggests something while nothing is loaded
        const hero = current ? null : quick[0];
        if (!hero) return null;
        const [c1, c2] = softPair(hero.title);
        return (
          <View style={{ marginHorizontal: 16, marginBottom: 14 }}>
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
              <Pressable accessibilityLabel="Play" onPress={() => playList(quick, 0)} style={{ position: 'absolute', right: 18, bottom: 18, width: 56, height: 56, borderRadius: 28, backgroundColor: '#15101E', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="play" size={24} color={C.amber} />
              </Pressable>
            </LinearGradient>
          </View>
        );
      })()}
      <View style={st.quickGrid}>
        {!ready && quick.length === 0 && [0, 1, 2, 3, 4, 5].map((k) => (
          <View key={k} style={{ width: wide ? '33.333%' : '50%', padding: 4 }}><View style={{ height: 56, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.08)' }} /></View>
        ))}
        {quick.map((t, i) => (
          <View key={t.id} style={{ width: wide ? '33.333%' : '50%', padding: 4 }}>
            <QuickPick t={t} onPress={() => playList(quick, i)} />
          </View>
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
      {ready && because.map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {(mine ?? []).map((m) => <React.Fragment key={m.title}>{shelf(m.title, m.tracks)}</React.Fragment>)}
      {ready && shelf('Trending indie tracks', auTop)}
      {ready && shelf('Popular worldwide this week', lbTop)}
      {favs.length > 0 && shelf('Your liked songs', favs)}
      {ready && quick.length === 0 && <HomeGhost />}
      <Pressable onPress={() => go({ tab: 'search' })} style={st.cta}>
        <Text style={{ color: '#1A0F14', fontWeight: '800' }}>Find something to play</Text>
      </Pressable>
    </ScrollView>
  );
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
function SearchTab() {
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
  const { navReq, clearNav } = useStore();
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
  return (
    <View style={{ flex: 1 }}>
      <View style={st.searchBox}>
        <Icon name="search" size={22} color={C.dim} />
        <TextInput value={text} onSubmitEditing={() => pick(text)}
          onChangeText={(v) => { setText(v); setRoot(null); offer(v); }}
          placeholder="What do you want to play?" placeholderTextColor={C.faint} returnKeyType="search" style={st.input} />
        {!!text && <Pressable accessibilityLabel="Clear search" hitSlop={8} onPress={() => { setText(''); offer(''); setRoot(null); }}><Icon name="close" size={22} color={C.dim} /></Pressable>}
      </View>
      {root?.radio && <Pills items={KINDS} value={kind} onChange={(k) => run(root.title, k)} />}
      {root ? <Browser root={root} /> : text.trim() ? (
        <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: 10, paddingBottom: 24, paddingHorizontal: 8 }}>
          {keywords(text, hints, history).map(({ q, past }) => (
            <Pressable key={q} accessibilityRole="button" accessibilityLabel={`Search ${q}`} onPress={() => pick(q)}
              style={({ hovered, pressed }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, minHeight: 50, borderRadius: 14, backgroundColor: hovered || pressed ? 'rgba(247,241,255,0.08)' : 'transparent' })}>
              <Icon name={past ? 'time-outline' : 'search'} size={20} color={C.dim} />
              <Keyword q={q} typed={text} />
            </Pressable>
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
                    <Pressable onPress={() => pick(q)}><Text style={{ color: C.text, fontWeight: '700', fontSize: 14 }}>{q}</Text></Pressable>
                    <Pressable accessibilityLabel={`Remove ${q}`} hitSlop={8} onPress={() => saveHistory((h) => h.filter((x) => x !== q))}><Icon name="close" size={16} color={C.dim} /></Pressable>
                  </View>
                ))}
              </View>
            </>
          )}
          <Text style={st.sectionTitle}>Browse all</Text>
          <View style={st.genreGrid}>
            {GENRES.map(([name, color]) => (
              <View key={name} style={st.genreCell}>
                <Pressable onPress={() => { track('search', { kind: 'category', category: name }); setText(name); offer(''); setRoot({ title: `${name} songs`, load: async () => ({ tracks: await categorySongs(name) }) }); }}
                  style={({ hovered }: any) => [st.genre, hovered && { transform: [{ scale: 1.02 }] }]}>
                  <LinearGradient colors={softPair(name)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <View style={{ position: 'absolute', right: -26, bottom: -26, width: 100, height: 100, borderRadius: 50, backgroundColor: 'rgba(255,255,255,0.08)' }} />
                  <Text style={st.genreText}>{name}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

/* ---------- Library ---------- */
function LibraryTab({ lib, setLib }: { lib: Lib; setLib: (l: Lib) => void }) {
  const wide = useWide();
  const { favs, queue } = useStore();
  const root = useMemo<Page | null>(() => {
    if (lib === 'stats') return null;
    if (lib === 'favorites') return { title: 'Liked Songs', load: async () => ({ tracks: favs }) };
    if (lib === 'queue') return { title: 'Queue', load: async () => ({ tracks: queue }) };
    if (lib === 'playlists') return { title: 'Playlists', live: true, header: <NewPlaylistBox />, load: async () => ({ playlists: getPlaylists().map((p) => ({ id: 'local:' + p.id, title: p.name, note: `${p.tracks.length} ${p.tracks.length === 1 ? 'song' : 'songs'}` })) }) };    if (lib === 'playlists') return { title: 'Playlists', live: true, header: <NewPlaylistBox />, load: async () => ({ playlists: getPlaylists().map((p) => ({ id: 'local:' + p.id, title: p.name, note: ` ` })) }) };
    return null;
  }, [lib, favs, queue]);
  return (
    <View style={{ flex: 1 }}>
      <Text style={st.pageTitle}>{!wide && inLibrary(lib) ? 'Your Library' : lib === 'queue' ? 'Queue' : LIBS.find(([k]) => k === lib)?.[1]}</Text>
      {!wide && inLibrary(lib) && <Pills items={LIBS.filter(([k]) => inLibrary(k))} value={lib} onChange={setLib} />}
      {lib === 'stats' ? <StatsScreen /> : (
        <Browser root={root} empty={<EmptyState icon="library-outline" title="Nothing here yet" text="Songs you like or queue will show up here." />} />
      )}
    </View>
  );
}

/* ---------- Chrome: sidebar, top bar, tabs ---------- */
function Logo({ compact }: { compact?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: compact ? 'center' : undefined, gap: 10 }}>
      <View style={st.logo}><Icon name="musical-notes" size={20} color="#1A0F14" /></View>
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

function Sidebar({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void; collapsed?: boolean; onToggle?: () => void }) {
  const items: { label: string; icon: IconName; on: boolean; press: () => void }[] = [
    { label: 'Tonight', icon: 'home-outline', on: nav.tab === 'home', press: () => go({ tab: 'home' }) },
    { label: 'Find', icon: 'search-outline', on: nav.tab === 'search', press: () => go({ tab: 'search' }) },
    { label: 'Liked', icon: 'heart-outline', on: nav.tab === 'library' && nav.lib === 'favorites', press: () => go({ tab: 'library', lib: 'favorites' }) },
    { label: 'Playlists', icon: 'albums-outline', on: nav.tab === 'library' && nav.lib === 'playlists', press: () => go({ tab: 'library', lib: 'playlists' }) },
    { label: 'Pulse', icon: 'stats-chart-outline', on: nav.tab === 'library' && nav.lib === 'stats', press: () => go({ tab: 'library', lib: 'stats' }) },
  ];
  return (
    <View style={{ width: 88, alignItems: 'center', paddingTop: 12, gap: 6 }}>
      <LinearGradient colors={[C.green, C.amber]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 48, height: 48, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
        <Text style={{ color: '#1A0F14', fontSize: 24, fontFamily: F.display }}>m</Text>
      </LinearGradient>
      {items.map((it) => (
        <Pressable key={it.label} accessibilityLabel={it.label} onPress={it.press}
          style={({ hovered }: any) => ({ width: 66, paddingTop: 11, paddingBottom: 8, borderRadius: 22, alignItems: 'center', gap: 4, backgroundColor: it.on ? C.cardHover : hovered ? 'rgba(247,241,255,0.06)' : 'transparent' })}>
          <Icon name={it.icon} size={24} color={it.on ? C.amber : C.dim} />
          <Text style={{ color: it.on ? C.amber : C.dim, fontSize: 11, fontWeight: '700' }}>{it.label}</Text>
        </Pressable>
      ))}
      <View style={{ flex: 1 }} />
      <AccountButton />
    </View>
  );
}

/** Keeps everything clear of the status bar, the camera cut-out and the gesture bar (Android draws the app behind them). */
function Screen({ children, style }: { children: React.ReactNode; style?: object }) {
  const i = useSafeAreaInsets();
  return <View style={[{ flex: 1, backgroundColor: C.bg, paddingTop: i.top, paddingBottom: i.bottom, paddingLeft: i.left, paddingRight: i.right }, style]}>{children}</View>;
}

/** Phone: the menu button and the logo. */
function TopBar({ nav, go, onEditTastes }: { nav: Nav; go: (n: Partial<Nav>) => void; onEditTastes: () => void }) {
  const { auth } = useAuth();
  const { notify, favs } = useStore();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const page = (label: string, icon: IconName, lib: Lib, note?: string): MenuItem => ({ label, icon, note, on: nav.tab === 'library' && nav.lib === lib, press: () => go({ tab: 'library', lib }) });
  const check = async () => { setChecking(true); const m = await checkNow(notify); setChecking(false); setOpen(false); notify(m); };
  return (
    <View style={st.topBar}>
      <IconBtn name="menu-outline" label="Menu" size={26} color={C.text} onPress={() => setOpen(true)} />
      <Logo />
      <SideMenu visible={open} onClose={() => setOpen(false)} name={userLabel(auth?.user)} version={`${appVersion} · ${updateLabel()}`}
        items={[
          page('Liked songs', 'heart-outline', 'favorites', favs.length ? String(favs.length) : undefined),
          page('Playlists', 'albums-outline', 'playlists'),
          page('Queue', 'list', 'queue'),
          page('Your stats', 'stats-chart-outline', 'stats'),
          { label: 'Edit tastes', icon: 'options-outline', press: onEditTastes },
        ]}
        foot={[
          ...(Platform.OS !== 'web' ? [{ label: checking ? 'Checking…' : 'Check for updates', icon: 'cloud-download-outline' as const, stay: true, press: () => { if (!checking) void check(); } }] : []),
          { label: 'Sign out', icon: 'log-out-outline', press: () => { void signOut(); } },
        ]} />
    </View>
  );
}

/** Desktop: the account, at the foot of the left rail. */
function AccountButton() {
  const insets = useSafeAreaInsets();
  const { auth } = useAuth();
  const [open, setOpen] = useState(false);
  const who = userLabel(auth?.user);
  const { notify } = useStore();
  const [checking, setChecking] = useState(false);
  return (
    <View style={{ alignItems: 'center', paddingBottom: 12 }}>
      <Pressable onPress={() => setOpen(true)} accessibilityLabel="Account" style={{ alignItems: 'center', gap: 6 }}>
        <View style={st.avatar}><Text style={{ color: '#1A0F14', fontWeight: '800' }}>{(who[0] || 'M').toUpperCase()}</Text></View>
        <Text numberOfLines={1} style={{ color: C.dim, fontSize: 11, fontWeight: '700', maxWidth: 80 }}>{who}</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'flex-start', justifyContent: 'flex-end', padding: 12, paddingTop: insets.top + 12 }}>
          <Pressable onPress={() => {}} style={{ width: 280, backgroundColor: '#2B2142', borderRadius: 8, overflow: 'hidden' }}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' }}>
              <Text style={{ color: C.dim, fontSize: 12 }}>Signed in as</Text>
              <Text numberOfLines={1} style={{ color: C.text, fontSize: 15, fontWeight: '700', marginTop: 2 }}>{who}</Text>
              <Text style={{ color: C.dim, fontSize: 11, marginTop: 6 }}>Mujik {appVersion} · {updateLabel()}</Text>
            </View>
            {Platform.OS !== 'web' && (
              <Pressable disabled={checking} onPress={async () => { setChecking(true); const m = await checkNow(notify); setChecking(false); setOpen(false); notify(m); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
                <Icon name="cloud-download-outline" size={20} color={C.dim} />
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{checking ? 'Checking…' : 'Check for updates'}</Text>
              </Pressable>
            )}
            <Pressable onPress={() => { setOpen(false); void signOut(); }} style={({ hovered }: any) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }, hovered && { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Icon name="log-out-outline" size={20} color={C.dim} />
              <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>Sign out</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
function BottomTabs({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void }) {
  const tabs: [Tab, string, IconName, IconName][] = [
    ['home', 'Home', 'home-outline', 'home'], ['search', 'Search', 'search-outline', 'search'], ['library', 'Library', 'library-outline', 'library'],
  ];
  return (
    <View style={st.tabs}>
      {tabs.map(([k, label, off, on]) => {
        const active = nav.tab === k && (k !== 'library' || inLibrary(nav.lib));
        return (
          <Pressable key={k} onPress={() => go(k === 'library' && !inLibrary(nav.lib) ? { tab: k, lib: 'favorites' } : { tab: k })} style={[st.tab, active && { backgroundColor: 'rgba(255,181,71,0.14)' }]}>
            <Icon name={active ? on : off} size={23} color={active ? C.amber : C.dim} />
            <Text style={{ color: active ? C.amber : C.dim, fontSize: 11, marginTop: 2, fontWeight: '700' }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Shell() {
  // undefined = still loading, null = first launch (ask for tastes)
  const [prefs, setPrefs] = useState<Prefs | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  useEffect(() => { loadPrefs().then(setPrefs); }, []);
  const onEditTastes = () => setEditing(true);
  const wide = useWide();
  const [nav, setNav] = useState<Nav>({ tab: 'home', lib: 'favorites' });
  const store = useStore();
  const { current, navReq, clearNav } = store;
  const stRef = useRef(store); stRef.current = store;
  // Keyboard shortcuts (web): space play/pause, ←/→ seek 5s (shift: 10s), ↑/↓ volume, Ctrl/Cmd+←/→ or P/N prev/next, M mute, S shuffle, R repeat
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      // in a text box Ctrl+arrow still moves the cursor word by word
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const c = stRef.current;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (k === 'arrowright' || k === 'arrowleft')) {
        e.preventDefault();
        // holding the keys down moves one song, not dozens
        if (!e.repeat) { if (k === 'arrowright') c.next(); else c.prev(); }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const seekBy = (d: number) => c.duration > 0 && c.seek(Math.max(0, Math.min(c.duration, c.position + d)));
      let used = true;
      if (k === ' ' || k === 'k') c.togglePlay();
      else if (k === 'arrowright') seekBy(e.shiftKey ? 10 : 5);
      else if (k === 'arrowleft') seekBy(e.shiftKey ? -10 : -5);
      else if (k === 'arrowup') c.setVolume(Math.min(1, c.volume + 0.05));
      else if (k === 'arrowdown') c.setVolume(Math.max(0, c.volume - 0.05));
      else if (k === 'n') c.next();
      else if (k === 'p') c.prev();
      else if (k === 'm') c.setVolume(c.volume === 0 ? 1 : 0);
      else if (k === 's') c.toggleShuffle();
      else if (k === 'r') c.cycleRepeat();
      else used = false;
      if (used) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  const navRef = useRef(nav); navRef.current = nav;
  const go = (n: Partial<Nav>) => {
    const from = navRef.current;
    const to = { ...from, ...n };
    if (to.tab !== from.tab || (to.tab === 'library' && to.lib !== from.lib)) pushBack(() => setNav(from));
    navRef.current = to;
    setNav(to);
    store.setLyricsOpen(false);
    setVideoOpen(false);
  };
  const videoOpen = useVideoOpen();
  // On the lyrics page the player bar fades out after a few seconds without input and returns on movement.
  const [idle, setIdle] = useState(false);
  const [lyricsFull, setLyricsFull] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useState(false);
  useEffect(() => { AsyncStorage.getItem('mujik.sidebar').then((v) => v === '1' && setSideCollapsed(true)); }, []);
  const toggleSide = () => setSideCollapsed((c) => { AsyncStorage.setItem('mujik.sidebar', c ? '0' : '1'); return !c; });
  const full = store.lyricsOpen && lyricsFull;
  const toggleFull = () => {
    const next = !lyricsFull;
    setLyricsFull(next);
    if (typeof document === 'undefined') return;
    if (next) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  };
  useEffect(() => { if (!store.lyricsOpen && lyricsFull) toggleFull(); }, [store.lyricsOpen]);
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
  useEffect(() => { screen(nav.tab === 'library' ? `/library/${nav.lib}` : `/${nav.tab}`); }, [nav.tab, nav.lib]);
  useEffect(() => {
    if (!navReq) return;
    if (navReq.kind === 'queue') { store.setQueueOpen(true); clearNav(); }
    else go({ tab: 'search' });
  }, [navReq]);
  const glow = current ? tint(current.title) : '#5B3A8C';

  const main = (
    <View style={[st.main, !wide && { borderRadius: 0 }]}>
      <LinearGradient colors={[glow + '40', 'rgba(21,16,30,0)']} style={st.mainGlow} pointerEvents="none" />
      {!wide && <TopBar nav={nav} go={go} onEditTastes={onEditTastes} />}
      <View style={{ flex: 1 }}>
        {/* keep tabs mounted so results survive tab switches */}
        <View style={[st.pane, nav.tab !== 'home' && st.hidden]}><HomeTab go={go} prefs={prefs ?? { languages: [], genres: [], artists: [] }} onEdit={onEditTastes} /></View>
        <View style={[st.pane, nav.tab !== 'search' && st.hidden]}><SearchTab /></View>
        <View style={[st.pane, nav.tab !== 'library' && st.hidden]}><LibraryTab lib={nav.lib} setLib={(lib) => go({ lib })} /></View>
      </View>
      {store.lyricsOpen && wide && !lyricsFull && <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}><LyricsView onClose={() => store.setLyricsOpen(false)} fullscreen={false} onToggleFull={toggleFull} /></View>}
      {videoOpen && wide && <VideoScreen />}
    </View>
  );

  const finish = (p: Prefs) => { setPrefs(p); savePrefs(p); setEditing(false); };
  if (prefs === undefined) return <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}><Loader size={40} /></View>;
  if (prefs === null || editing) {
    return (
      <Screen>
        <StatusBar style="light" />
        <Onboarding initial={prefs} onDone={finish} onSkip={() => finish(prefs || { languages: [], genres: [], artists: [] })} />
      </Screen>
    );
  }

  return (
    <Screen style={{ userSelect: 'none' } as object}>
      <StatusBar style="light" />
      {wide ? (
        <View style={{ flex: 1, padding: 8, gap: 8 }}>
          <View style={{ flex: 1, flexDirection: 'row', gap: 8, minHeight: 0 }}>
            <Sidebar nav={nav} go={go} />
            {main}
            {store.queueOpen && <QueuePanel />}
          </View>
          {full && <View style={[StyleSheet.absoluteFill, { zIndex: 5 }]}><LyricsView onClose={() => store.setLyricsOpen(false)} fullscreen onToggleFull={toggleFull} /></View>}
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
    </Screen>
  );
}

/** Everything below the sign-in screen is remounted for each listener, so one listener never sees another's data. */
function AuthGate() {
  const { auth, ready } = useAuth();
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!auth) return <Login />;
  return <StoreProvider key={auth.user.id}><ConnectProvider><Shell /><AutoUpdate /></ConnectProvider></StoreProvider>;
}

export default function App() {
  const [fontsReady] = useFonts({ BricolageGrotesque_700Bold, BricolageGrotesque_800ExtraBold });
  if (!fontsReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  // The player goes first so the screens are drawn over it: Android doesn't reliably fade a WebView, and YouTube's messages can show through.
  return <SafeAreaProvider><AuthGate /><YouTubeHost /></SafeAreaProvider>;
}

const st = StyleSheet.create({
  main: { flex: 1, backgroundColor: C.panel, borderRadius: 28, overflow: 'hidden', minHeight: 0 },
  mainGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 300 },
  pane: { flex: 1 },
  hidden: { display: 'none' },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 8, paddingRight: 16, paddingVertical: 10 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  logo: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
  sidePanel: { backgroundColor: C.panel, borderRadius: 28, padding: 12 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 10, paddingHorizontal: 8 },
  libItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 6 },
  libArt: { width: 48, height: 48, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  greet: { color: C.text, fontSize: 34, fontFamily: F.display, paddingHorizontal: 20, paddingTop: 6, paddingBottom: 14, letterSpacing: -0.7 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  cta: { alignSelf: 'center', backgroundColor: C.text, borderRadius: 24, paddingHorizontal: 22, paddingVertical: 12, marginTop: 30 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#2B2142', borderWidth: 1, borderColor: 'rgba(247,241,255,0.1)', borderRadius: 20, marginHorizontal: 16, marginTop: 12, paddingHorizontal: 18, height: 54 },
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
