/**
 * "Your stats" — what this device has actually listened to.
 *
 * Built entirely from the local history in `stats.ts`: no account needed and
 * nothing leaves the device.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFloor } from './glass';
import { Art, C, F, Card, EmptyState, GreenPlay, Pill, Shelf, useWide } from './ui';
import { Enter } from './motion';
import { useStore } from './store';
import { track } from './analytics';
import { forget, whatILearned } from './taste';
import { Bucket, Count, RANGES, Range, Stats, humanHour, humanMs, summarize, trackOf, useHistory } from './stats';

function Tile({ icon, value, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; value: string; label: string }) {
  return (
    <Enter scale={0.92} spring ms={420} style={st.tile}>
      <Ionicons name={icon} size={18} color={C.green} />
      <Enter key={value} y={10}><Text numberOfLines={1} style={st.tileValue}>{value}</Text></Enter>
      <Text numberOfLines={1} style={st.tileLabel}>{label}</Text>
    </Enter>
  );
}

/** What the suggestions are based on. Looked up when the page opens. */
function Learned() {
  const [l, setL] = useState<Awaited<ReturnType<typeof whatILearned>> | null>(null);
  useEffect(() => { let live = true; void whatILearned().then((x) => { if (live) setL(x); }); return () => { live = false; }; }, []);
  if (!l || (!l.likes.length && !l.less.length)) return null;
  const count = (n: number, what: string) => `${n} ${n === 1 ? what : what + 's'}`;
  const chips = (names: string[], color: string) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
      {names.map((n, i) => (
        <Enter key={n} i={i} scale={0.9}><View style={{ borderRadius: 999, borderWidth: 1, borderColor: color, paddingHorizontal: 14, paddingVertical: 7 }}><Text style={{ color: C.text, fontSize: 13, fontWeight: '600' }}>{n}</Text></View></Enter>
      ))}
    </View>
  );
  return (
    <View style={{ paddingHorizontal: 20 }}>
      <Text style={[st.section, { paddingHorizontal: 0 }]}>What Mujik has learned</Text>
      <Text style={[st.sub, { marginTop: 4 }]}>From {count(l.finished, 'song')} you played, {l.skipped} you skipped and {l.liked} you liked. It adjusts with every song.</Text>
      {l.likes.length > 0 && chips(l.likes, 'rgba(183,156,255,0.45)')}
      {l.less.length > 0 && <><Text style={[st.sub, { marginTop: 16 }]}>You hear less of</Text>{chips(l.less, 'rgba(247,241,255,0.14)')}</>}
    </View>
  );
}

function Bars({ data, caption }: { data: Bucket[]; caption: string }) {
  const max = Math.max(1, ...data.map((d) => d.plays));
  return (
    <View style={{ marginTop: 10 }}>
      <View style={st.chart}>
        {data.map((d, i) => (
          <View key={i} style={{ flex: 1, alignItems: 'center', gap: 6, minWidth: 0 }}>
            <View style={st.barTrack}>
              <Enter i={i / 2} y={0} scale={0.2} ms={520} style={[st.bar, { transformOrigin: 'bottom', height: `${d.plays ? Math.max(8, (d.plays / max) * 100) : 2}%` }, !d.plays && { backgroundColor: '#2B2142' }]} />
            </View>
            <Text numberOfLines={1} style={st.barLabel}>{d.label}</Text>
          </View>
        ))}
      </View>
      <Text style={st.caption}>{caption}</Text>
    </View>
  );
}

function RankRow({ c, i, onPress }: { c: Count; i: number; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ hovered }: any) => [st.row, hovered && { backgroundColor: 'rgba(255,255,255,0.1)' }]}>
      {({ hovered }: any) => (
        <>
          <View style={{ width: 26, alignItems: 'center' }}>
            {hovered ? <Ionicons name="play" size={15} color={C.text} /> : <Text style={{ color: C.dim, fontSize: 15 }}>{i + 1}</Text>}
          </View>
          <Art uri={c.art} seed={c.title} size={44} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={st.rowTitle}>{c.title}</Text>
            <Text numberOfLines={1} style={st.rowSub}>{c.sub}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={st.rowCount}>{c.plays} {c.plays === 1 ? 'play' : 'plays'}</Text>
            <Text style={st.rowSub}>{humanMs(c.ms)}</Text>
          </View>
        </>
      )}
    </Pressable>
  );
}

export function StatsScreen() {
  const wide = useWide(), floor = useFloor();
  const { playList } = useStore('playList');
  const { history, ready } = useHistory();
  const [range, setRange] = useState<Range>('30d');
  const [confirmClear, setConfirmClear] = useState(false);
  const stats: Stats = useMemo(() => summarize(history, range), [history, range]);

  const pickRange = (r: Range) => { setRange(r); track('stats_range', { range: r }); };
  const playTop = (list: Count[], i: number) => {
    playList(list.map((c) => trackOf(c.listen)), i);
    track('stats_play', { title: list[i].title, artist: list[i].sub || list[i].title });
  };

  if (!ready) return <View style={{ flex: 1 }} />;
  if (history.length === 0) {
    return (
      <ScrollView contentContainerStyle={{ paddingTop: 20 }}>
        <EmptyState icon="stats-chart-outline" title="No stats yet"
          text="Play a few songs and this page will fill up with your top artists, your top tracks and how much you've listened." />
      </ScrollView>
    );
  }

  const unit = range === 'all' ? 'month' : 'day';
  const busiest = stats.buckets.reduce((a, b) => (b.plays > a.plays ? b : a), stats.buckets[0]);
  const top = stats.topTracks.slice(0, 20);

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 + floor }}>
      <View style={st.head}>
        <Text style={st.sub}>Counted on this device from what you play — {stats.plays === 0 ? 'nothing yet in this period' : `${stats.plays} ${stats.plays === 1 ? 'play' : 'plays'}`}.</Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 6 }}>
        {RANGES.map(([k, label]) => <Pill key={k} label={label} active={range === k} onPress={() => pickRange(k)} />)}
      </ScrollView>

      {stats.plays === 0 ? (
        <EmptyState icon="calendar-outline" title="Nothing in this period" text="Try a wider range." />
      ) : (
        <>
          <View style={st.tiles}>
            <View style={{ width: wide ? '25%' : '50%', padding: 5 }}><Tile icon="musical-notes" value={String(stats.plays)} label={stats.plays === 1 ? 'song played' : 'songs played'} /></View>
            <View style={{ width: wide ? '25%' : '50%', padding: 5 }}><Tile icon="time" value={humanMs(stats.ms)} label="listening time" /></View>
            <View style={{ width: wide ? '25%' : '50%', padding: 5 }}><Tile icon="people" value={String(stats.artists)} label={stats.artists === 1 ? 'artist' : 'artists'} /></View>
            <View style={{ width: wide ? '25%' : '50%', padding: 5 }}>
              {stats.streak > 1
                ? <Tile icon="flame" value={`${stats.streak} days`} label="listening streak" />
                : <Tile icon="moon" value={stats.peakHour === null ? '—' : humanHour(stats.peakHour)} label="you listen most at" />}
            </View>
          </View>

          <Text style={st.section}>Your listening</Text>
          <Bars data={stats.buckets} caption={`Plays per ${unit} · busiest ${unit}: ${busiest?.plays || 0} ${(busiest?.plays || 0) === 1 ? 'play' : 'plays'}`} />

          {stats.topArtists.length > 0 && (
            <Shelf title="Your top artists">
              {stats.topArtists.slice(0, 12).map((a, i) => (
                <Card key={a.key} round title={a.title} sub={`${a.plays} ${a.plays === 1 ? 'play' : 'plays'} · ${humanMs(a.ms)}`} art={a.art}
                  onPress={() => {
                    const list = stats.topTracks.filter((t) => t.listen.artists.concat(t.sub).some((n) => n.toLowerCase() === a.key));
                    if (list.length) playTop(list, 0);
                    track('stats_artist', { artist: a.title, plays: a.plays });
                  }} />
              ))}
            </Shelf>
          )}

          <Learned />

          {top.length > 0 && (
            <>
              <View style={st.sectionRow}>
                <Text style={[st.section, { paddingTop: 0 }]}>Your top songs</Text>
                <GreenPlay size={40} onPress={() => playTop(top, 0)} />
              </View>
              {top.map((c, i) => <Enter key={c.key} i={i} off={i > 9}><RankRow c={c} i={i} onPress={() => playTop(top, i)} /></Enter>)}
            </>
          )}
        </>
      )}

      <Pressable
        onPress={() => {
          if (!confirmClear) return setConfirmClear(true);
          forget();
          setConfirmClear(false);
          track('stats_cleared');
        }}
        style={st.clear}>
        <Text style={{ color: confirmClear ? C.pink : C.faint, fontSize: 13, fontWeight: '600' }}>
          {confirmClear ? 'Tap again to erase your listening history' : 'Clear listening history'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  head: { paddingHorizontal: 20, paddingTop: 10 },
  sub: { color: C.dim, fontSize: 13.5, lineHeight: 19 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 11, paddingTop: 6 },
  tile: { backgroundColor: C.cardHover, borderRadius: 24, padding: 18, gap: 6, minHeight: 116, justifyContent: 'center' },
  tileValue: { color: C.text, fontSize: 28, fontFamily: F.display, letterSpacing: -0.8 },
  tileLabel: { color: C.dim, fontSize: 12, fontWeight: '600' },
  section: { color: C.text, fontSize: 22, fontFamily: F.displayB, paddingHorizontal: 20, paddingTop: 26, letterSpacing: -0.4 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 26, paddingBottom: 6 },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 150, paddingHorizontal: 20, paddingTop: 10 },
  barTrack: { flex: 1, width: '100%', maxWidth: 30, justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 8, backgroundColor: C.green, minHeight: 2 },
  barLabel: { color: C.faint, fontSize: 10, fontWeight: '600' },
  caption: { color: C.faint, fontSize: 12, paddingHorizontal: 20, paddingTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, paddingHorizontal: 12, marginHorizontal: 8, borderRadius: 18 },
  rowTitle: { color: C.text, fontSize: 15, fontWeight: '600' },
  rowSub: { color: C.dim, fontSize: 13, marginTop: 2 },
  rowCount: { color: C.text, fontSize: 13, fontWeight: '700' },
  clear: { alignSelf: 'center', marginTop: 34, padding: 10 },
});
