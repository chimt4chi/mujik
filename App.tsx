import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Track, albumTracks, artistPage, audiusTrending, findArtistId, releaseTracks, search, searchAll, trending, userListens, userPlaylists, validateToken } from './src/api';
import { StoreProvider, useStore } from './src/store';
import { YouTubeHost } from './src/YouTubeHost';
import { Art, Browser, C, Card, EmptyState, GreenPlay, IconName, MiniPlayer, Page, PlayBar, Pill, QuickPick, Shelf, tint, useWide } from './src/ui';

type Tab = 'home' | 'search' | 'library' | 'account';
type Lib = 'favorites' | 'queue' | 'listens' | 'playlists';
type Nav = { tab: Tab; lib: Lib };
type Kind = 'all' | 'audius' | 'recording' | 'artist' | 'release-group';

const KINDS: readonly (readonly [Kind, string])[] = [['all', 'All'], ['recording', 'Songs'], ['artist', 'Artists'], ['release-group', 'Albums'], ['audius', 'Indie (Audius)']];
const LIBS: readonly (readonly [Lib, string])[] = [['favorites', 'Liked Songs'], ['queue', 'Queue'], ['listens', 'My listens'], ['playlists', 'Playlists']];
const GENRES: [string, string][] = [
  ['Pop', '#8d67ab'], ['Hip-Hop', '#ba5d07'], ['Electronic', '#0d73ec'], ['Lo-fi', '#477d95'], ['Rock', '#e61e32'], ['Chill', '#1e3264'],
  ['Jazz', '#503750'], ['Classical', '#7d4b32'], ['Workout', '#af2896'], ['Focus', '#006450'], ['R&B', '#dc148c'], ['Indie', '#8c1932'],
];

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

function Pills<T extends string>({ items, value, onChange }: { items: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 10 }}>
      {items.map(([k, label]) => <Pill key={k} label={label} active={value === k} onPress={() => onChange(k)} />)}
    </ScrollView>
  );
}

/* ---------- Home ---------- */
function HomeTab({ go }: { go: (n: Partial<Nav>) => void }) {
  const wide = useWide();
  const { favs, playList, current, playing } = useStore();
  const [lbTop, setLbTop] = useState<Track[]>([]);
  const [auTop, setAuTop] = useState<Track[]>([]);
  useEffect(() => {
    trending().then(setLbTop).catch(() => {});
    audiusTrending(20).then(setAuTop).catch(() => {});
  }, []);
  const quick = useMemo(() => [...favs, ...auTop, ...lbTop].filter((t, i, a) => a.findIndex((x) => x.id === t.id) === i).slice(0, 6), [favs, auTop, lbTop]);
  const shelf = (title: string, tracks: Track[]) => tracks.length > 0 && (
    <Shelf title={title}>
      {tracks.map((t, i) => (
        <Card key={t.id + i} title={t.title} sub={t.artist} art={t.art} active={current?.id === t.id} onPress={() => playList(tracks, i)} />
      ))}
    </Shelf>
  );
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
      <Text style={st.greet}>{greeting()}</Text>
      <View style={st.quickGrid}>
        {quick.map((t, i) => (
          <View key={t.id} style={{ width: wide ? '33.333%' : '50%', padding: 4 }}>
            <QuickPick t={t} onPress={() => playList(quick, i)} />
          </View>
        ))}
      </View>
      {shelf('Trending on Audius · full tracks', auTop)}
      {shelf('Popular worldwide this week', lbTop)}
      {favs.length > 0 && shelf('Your liked songs', favs)}
      {quick.length === 0 && <EmptyState icon="musical-notes" title="Loading your mix…" text="Trending music will appear here." />}
      <Pressable onPress={() => go({ tab: 'search' })} style={st.cta}>
        <Text style={{ color: '#000', fontWeight: '800' }}>Find something to play</Text>
      </Pressable>
    </ScrollView>
  );
}

/* ---------- Search ---------- */
function SearchTab() {
  const [text, setText] = useState('');
  const [root, setRoot] = useState<Page | null>(null);
  const timer = useRef<any>(null);
  const { navReq, clearNav } = useStore();
  // Open an artist/album requested from elsewhere (player bar).
  useEffect(() => {
    if (!navReq || navReq.kind === 'queue' || !navReq.track) return;
    const t = navReq.track;
    if (navReq.kind === 'artist') {
      setRoot({ title: t.artist, label: 'Artist', load: async () => {
        const id = t.artistId || (await findArtistId(t.artist));
        if (!id) throw new Error(`Couldn’t find an artist page for ${t.artist}`);
        return { artist: await artistPage(id, t.artist) };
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
    setRoot({ title: q, load: async () => {
      if (k === 'all') return { all: await searchAll(q) };
      const r = await search(k, q);
      return k === 'recording' || k === 'audius' ? { tracks: r as Track[] } : { groups: r as any };
    } });
  };
  return (
    <View style={{ flex: 1 }}>
      <View style={st.searchBox}>
        <Ionicons name="search" size={22} color="#000" />
        <TextInput value={text} onSubmitEditing={() => { clearTimeout(timer.current); run(text); }}
          onChangeText={(v) => {
            setText(v);
            clearTimeout(timer.current);
            if (!v.trim()) { setRoot(null); return; }
            // search as you type, once the pause is long enough not to flood the free APIs
            if (v.trim().length >= 2) timer.current = setTimeout(() => run(v), 600);
          }}
          placeholder="What do you want to play?" placeholderTextColor="#6a6a6a" returnKeyType="search" style={st.input} />
        {!!text && <Pressable onPress={() => { setText(''); setRoot(null); }}><Ionicons name="close" size={22} color="#000" /></Pressable>}
      </View>
      {root ? <Browser root={root} /> : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
          <Text style={st.sectionTitle}>Browse all</Text>
          <View style={st.genreGrid}>
            {GENRES.map(([name, color]) => (
              <View key={name} style={st.genreCell}>
                <Pressable onPress={() => { setText(name); run(name, 'audius'); }}
                  style={({ hovered }: any) => [st.genre, { backgroundColor: color }, hovered && { transform: [{ scale: 1.02 }] }]}>
                  <Text style={st.genreText}>{name}</Text>
                  <Ionicons name="musical-notes" size={64} color="rgba(0,0,0,0.25)" style={st.genreIcon} />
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
  const { favs, queue, lbCfg } = useStore();
  const root = useMemo<Page | null>(() => {
    if (lib === 'favorites') return { title: 'Liked Songs', load: async () => ({ tracks: favs }) };
    if (lib === 'queue') return { title: 'Queue', load: async () => ({ tracks: queue }) };
    if (!lbCfg.user) return null;
    if (lib === 'listens') return { title: 'My listens', load: async () => ({ tracks: await userListens(lbCfg.user) }) };
    return { title: 'Playlists', load: async () => ({ playlists: await userPlaylists(lbCfg.user, lbCfg.token || undefined) }) };
  }, [lib, favs, queue, lbCfg.user, lbCfg.token]);
  return (
    <View style={{ flex: 1 }}>
      <Text style={st.pageTitle}>Your Library</Text>
      <Pills items={LIBS} value={lib} onChange={setLib} />
      <Browser root={root} empty={<EmptyState icon="person-circle-outline" title="Connect ListenBrainz"
        text="Add your username in your profile to see your listens and playlists." />} />
    </View>
  );
}

/* ---------- Account ---------- */
function AccountTab() {
  const { lbCfg, saveLB, ytKey, saveYtKey } = useStore();
  const [ytk, setYtk] = useState(ytKey);
  useEffect(() => setYtk(ytKey), [ytKey]);
  const [user, setUser] = useState(lbCfg.user);
  const [token, setToken] = useState(lbCfg.token);
  const [msg, setMsg] = useState('');
  const save = async () => {
    let cfg = { user: user.trim(), token: token.trim() };
    setMsg('Saved.');
    if (cfg.token) {
      try {
        const v = await validateToken(cfg.token);
        if (v.valid) { if (!cfg.user) { cfg = { ...cfg, user: v.user_name! }; setUser(v.user_name!); } setMsg(`Connected as ${v.user_name} — plays will scrobble.`); }
        else setMsg('That token is invalid.');
      } catch (e: any) { setMsg('Could not validate: ' + e.message); }
    }
    saveLB(cfg);
  };
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
      <Text style={st.pageTitle}>Profile & settings</Text>
      <View style={st.panelCard}>
        <Text style={st.label}>LISTENBRAINZ USERNAME</Text>
        <TextInput value={user} onChangeText={setUser} placeholder="Username" placeholderTextColor={C.faint} autoCapitalize="none" style={st.field} />
        <Text style={[st.label, { marginTop: 16 }]}>USER TOKEN</Text>
        <TextInput value={token} onChangeText={setToken} placeholder="Paste your token" placeholderTextColor={C.faint} secureTextEntry autoCapitalize="none" style={st.field} />
        <Text style={st.fine}>Get it at listenbrainz.org/settings. Stored only on this device; used to scrobble what you play.</Text>
        <Pressable onPress={save} style={({ hovered }: any) => [st.save, hovered && { transform: [{ scale: 1.03 }] }]}>
          <Text style={{ color: '#000', fontWeight: '800' }}>Save & connect</Text>
        </Pressable>
        {!!msg && <Text style={{ color: C.green, marginTop: 12 }}>{msg}</Text>}
      </View>
      <View style={st.panelCard}>
        <Text style={st.label}>YOUTUBE API KEY (FULL SONGS)</Text>
        <TextInput value={ytk} onChangeText={setYtk} placeholder="Paste your YouTube Data API v3 key" placeholderTextColor={C.faint} secureTextEntry autoCapitalize="none" style={st.field} />
        <Text style={st.fine}>Songs missing on Audius are played in full from YouTube instead of a 30s preview. Create a free key in Google Cloud Console (enable "YouTube Data API v3"). Each lookup uses 100 of the default 10,000 daily quota units, about 100 new songs a day. Stored only on this device.</Text>
        <Pressable onPress={() => saveYtKey(ytk)} style={({ hovered }: any) => [st.save, hovered && { transform: [{ scale: 1.03 }] }]}>
          <Text style={{ color: '#000', fontWeight: '800' }}>{ytk.trim() ? 'Save key' : 'Clear key'}</Text>
        </Pressable>
      </View>
      <View style={st.panelCard}>
        <Text style={st.label}>SOURCES</Text>
        <Text style={st.fine}>Metadata: MusicBrainz · Artwork: Cover Art Archive · Discovery & listens: ListenBrainz · Audio: Audius full tracks, then YouTube (with your key), then 30-second iTunes previews.</Text>
      </View>
    </ScrollView>
  );
}

/* ---------- Chrome: sidebar, top bar, tabs ---------- */
function Logo() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={st.logo}><Ionicons name="musical-notes" size={20} color="#000" /></View>
      <Text style={{ color: C.text, fontSize: 22, fontWeight: '900', letterSpacing: -0.5 }}>Mujik</Text>
    </View>
  );
}

function NavItem({ icon, active, label, onPress }: { icon: IconName; active: boolean; label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ hovered }: any) => st.navItem}>
      {({ hovered }: any) => (
        <>
          <Ionicons name={icon} size={26} color={active || hovered ? C.text : C.dim} />
          <Text style={{ color: active || hovered ? C.text : C.dim, fontSize: 16, fontWeight: '700' }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

function Sidebar({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void }) {
  const { favs, queue } = useStore();
  const items: { lib: Lib; title: string; sub: string; icon: IconName; color: string }[] = [
    { lib: 'favorites', title: 'Liked Songs', sub: `Playlist · ${favs.length} songs`, icon: 'heart', color: '#4b2fd6' },
    { lib: 'queue', title: 'Queue', sub: `${queue.length} songs`, icon: 'list', color: '#1f6f4a' },
    { lib: 'listens', title: 'My listens', sub: 'ListenBrainz', icon: 'time', color: '#8d3b2e' },
    { lib: 'playlists', title: 'Playlists', sub: 'ListenBrainz', icon: 'albums', color: '#477d95' },
  ];
  return (
    <View style={{ width: 300, gap: 8 }}>
      <View style={st.sidePanel}>
        <View style={{ padding: 8, paddingBottom: 18 }}><Logo /></View>
        <NavItem icon={nav.tab === 'home' ? 'home' : 'home-outline'} label="Home" active={nav.tab === 'home'} onPress={() => go({ tab: 'home' })} />
        <NavItem icon={nav.tab === 'search' ? 'search' : 'search-outline'} label="Search" active={nav.tab === 'search'} onPress={() => go({ tab: 'search' })} />
      </View>
      <View style={[st.sidePanel, { flex: 1 }]}>
        <NavItem icon={nav.tab === 'library' ? 'library' : 'library-outline'} label="Your Library" active={nav.tab === 'library'} onPress={() => go({ tab: 'library' })} />
        <ScrollView showsVerticalScrollIndicator={false}>
          {items.map((it) => {
            const active = nav.tab === 'library' && nav.lib === it.lib;
            return (
              <Pressable key={it.lib} onPress={() => go({ tab: 'library', lib: it.lib })}
                style={({ hovered }: any) => [st.libItem, (hovered || active) && { backgroundColor: C.cardHover }]}>
                <View style={[st.libArt, { backgroundColor: it.color }]}><Ionicons name={it.icon} size={22} color="#fff" /></View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={{ color: active ? C.green : C.text, fontWeight: '600', fontSize: 15 }}>{it.title}</Text>
                  <Text numberOfLines={1} style={{ color: C.dim, fontSize: 13, marginTop: 2 }}>{it.sub}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

function TopBar({ wide, go, active }: { wide: boolean; go: (n: Partial<Nav>) => void; active: boolean }) {
  const { lbCfg } = useStore();
  const letter = (lbCfg.user || 'M')[0].toUpperCase();
  return (
    <View style={st.topBar}>
      {!wide ? <Logo /> : <View />}
      <Pressable onPress={() => go({ tab: 'account' })} style={[st.avatar, active && { borderColor: C.green }]}>
        <Text style={{ color: '#000', fontWeight: '800' }}>{letter}</Text>
      </Pressable>
    </View>
  );
}

function BottomTabs({ nav, go }: { nav: Nav; go: (n: Partial<Nav>) => void }) {
  const tabs: [Tab, string, IconName, IconName][] = [
    ['home', 'Home', 'home-outline', 'home'], ['search', 'Search', 'search-outline', 'search'], ['library', 'Your Library', 'library-outline', 'library'],
  ];
  return (
    <LinearGradient colors={['rgba(0,0,0,0.85)', '#000']} style={st.tabs}>
      {tabs.map(([k, label, off, on]) => {
        const active = nav.tab === k;
        return (
          <Pressable key={k} onPress={() => go({ tab: k })} style={st.tab}>
            <Ionicons name={active ? on : off} size={25} color={active ? C.text : C.dim} />
            <Text style={{ color: active ? C.text : C.dim, fontSize: 11, marginTop: 3, fontWeight: '600' }}>{label}</Text>
          </Pressable>
        );
      })}
    </LinearGradient>
  );
}

function Shell() {
  const wide = useWide();
  const [nav, setNav] = useState<Nav>({ tab: 'home', lib: 'favorites' });
  const store = useStore();
  const { current, navReq, clearNav } = store;
  const stRef = useRef(store); stRef.current = store;
  // Keyboard shortcuts (web): space play/pause, ←/→ seek 5s (shift: 10s), ↑/↓ volume, N/P next/prev, M mute, S shuffle, R repeat
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const c = stRef.current;
      const k = e.key.toLowerCase();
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
  const go = (n: Partial<Nav>) => setNav((p) => ({ ...p, ...n }));
  useEffect(() => {
    if (!navReq) return;
    if (navReq.kind === 'queue') { go({ tab: 'library', lib: 'queue' }); clearNav(); }
    else go({ tab: 'search' });
  }, [navReq]);
  const glow = current ? tint(current.title) : '#2c3e6b';

  const main = (
    <View style={[st.main, !wide && { borderRadius: 0 }]}>
      <LinearGradient colors={[glow, 'rgba(18,18,18,0)']} style={st.mainGlow} pointerEvents="none" />
      <TopBar wide={wide} go={go} active={nav.tab === 'account'} />
      <View style={{ flex: 1 }}>
        {/* keep tabs mounted so results survive tab switches */}
        <View style={[st.pane, nav.tab !== 'home' && st.hidden]}><HomeTab go={go} /></View>
        <View style={[st.pane, nav.tab !== 'search' && st.hidden]}><SearchTab /></View>
        <View style={[st.pane, nav.tab !== 'library' && st.hidden]}><LibraryTab lib={nav.lib} setLib={(lib) => go({ lib })} /></View>
        <View style={[st.pane, nav.tab !== 'account' && st.hidden]}><AccountTab /></View>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      {wide ? (
        <View style={{ flex: 1, padding: 8, gap: 8 }}>
          <View style={{ flex: 1, flexDirection: 'row', gap: 8, minHeight: 0 }}>
            <Sidebar nav={nav} go={go} />
            {main}
          </View>
          <PlayBar />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {main}
          <MiniPlayer />
          <BottomTabs nav={nav} go={go} />
        </View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return <StoreProvider><Shell /><YouTubeHost /></StoreProvider>;
}

const st = StyleSheet.create({
  main: { flex: 1, backgroundColor: C.panel, borderRadius: 8, overflow: 'hidden', minHeight: 0 },
  mainGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 300 },
  pane: { flex: 1 },
  hidden: { display: 'none' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  logo: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' },
  sidePanel: { backgroundColor: C.panel, borderRadius: 8, padding: 12 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 10, paddingHorizontal: 8 },
  libItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 6 },
  libArt: { width: 48, height: 48, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  greet: { color: C.text, fontSize: 30, fontWeight: '900', paddingHorizontal: 20, paddingTop: 6, paddingBottom: 14, letterSpacing: -0.7 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  cta: { alignSelf: 'center', backgroundColor: C.text, borderRadius: 24, paddingHorizontal: 22, paddingVertical: 12, marginTop: 30 },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 24, marginHorizontal: 16, marginTop: 4, paddingHorizontal: 14, height: 48 },
  input: { flex: 1, color: '#000', fontSize: 16, fontWeight: '500', height: '100%', outlineStyle: 'none' } as object,
  sectionTitle: { color: C.text, fontSize: 22, fontWeight: '800', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 10 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12 },
  genreCell: { width: '50%', padding: 4, minWidth: 150, flexGrow: 1, maxWidth: '50%' },
  genre: { height: 100, borderRadius: 8, padding: 14, overflow: 'hidden' },
  genreText: { color: '#fff', fontSize: 20, fontWeight: '800' },
  genreIcon: { position: 'absolute', right: -6, bottom: -6, transform: [{ rotate: '22deg' }] },
  pageTitle: { color: C.text, fontSize: 28, fontWeight: '900', paddingHorizontal: 20, paddingTop: 4, letterSpacing: -0.6 },
  panelCard: { marginHorizontal: 16, marginTop: 16, padding: 20, borderRadius: 10, backgroundColor: C.card },
  label: { color: C.dim, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 8 },
  field: { color: C.text, fontSize: 16, backgroundColor: '#2a2a2a', borderRadius: 6, paddingHorizontal: 14, paddingVertical: 12, outlineStyle: 'none' } as object,
  fine: { color: C.dim, fontSize: 13, lineHeight: 19, marginTop: 10 },
  save: { alignSelf: 'flex-start', backgroundColor: C.green, borderRadius: 24, paddingHorizontal: 24, paddingVertical: 12, marginTop: 16 },
  tabs: { flexDirection: 'row', paddingTop: 8, paddingBottom: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
