/** What the listener likes: asked at the very start, and opened again from Settings and Home. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { pushBack } from './back';
import { Glass, glass } from './glass';
import { Icon } from './icon';
import { Enter } from './motion';
import { C, F, Field, IconName, sink } from './ui';
import { GENRES, LANGUAGES, Prefs } from './prefs';

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const has = (list: string[], v: string) => list.some((x) => x.toLowerCase() === v.toLowerCase());

/** Each language in its own letters. */
const OWN: Record<string, string> = { Hindi: 'हिन्दी', English: 'English', Punjabi: 'ਪੰਜਾਬੀ', Tamil: 'தமிழ்', Telugu: 'తెలుగు', Bengali: 'বাংলা', Marathi: 'मराठी', Kannada: 'ಕನ್ನಡ', Malayalam: 'മലയാളം', Korean: '한국어', Spanish: 'Español', Japanese: '日本語' };
const LOOK: Record<string, [IconName, string]> = {
  Pop: ['musical-notes-outline', '#FF7EB6'], 'Hip-Hop': ['mic-outline', '#FFB547'], Rock: ['flash-outline', '#FF6B5B'], Electronic: ['pulse-outline', '#6FB6FF'],
  'Lo-fi': ['headset-outline', '#B79CFF'], Chill: ['cafe-outline', '#5CE0C0'], 'R&B': ['disc-outline', '#FF7EB6'], Indie: ['leaf-outline', '#5CE0C0'],
  Jazz: ['wine-outline', '#FFB547'], Classical: ['musical-note-outline', '#B79CFF'], Workout: ['barbell-outline', '#FF6B5B'], Focus: ['bulb-outline', '#6FB6FF'],
  Romantic: ['rose-outline', '#FF7EB6'], Party: ['sparkles-outline', '#FFB547'], Devotional: ['flame-outline', '#FF6B5B'], Sufi: ['moon-outline', '#6FB6FF'],
};
/** Names to tap instead of typing, by language. */
const KNOWN: Record<string, string[]> = {
  Hindi: ['Arijit Singh', 'Shreya Ghoshal', 'A.R. Rahman', 'Pritam'], English: ['The Weeknd', 'Taylor Swift', 'Ed Sheeran', 'Billie Eilish'], Punjabi: ['Diljit Dosanjh', 'AP Dhillon', 'Karan Aujla'],
  Tamil: ['Anirudh Ravichander', 'Sid Sriram'], Telugu: ['Devi Sri Prasad', 'Thaman S'], Bengali: ['Anupam Roy', 'Rupam Islam'], Marathi: ['Ajay-Atul'], Kannada: ['Vijay Prakash'], Malayalam: ['Vineeth Sreenivasan', 'Sushin Shyam'],
  Korean: ['BTS', 'BLACKPINK', 'IU'], Spanish: ['Bad Bunny', 'Shakira', 'KAROL G'], Japanese: ['YOASOBI', 'Kenshi Yonezu'],
};

/** Tiles of one width that fill the row, as many as fit. */
function Tiles({ items, min, tall, tile, sel, onPick }: { items: string[]; min: number; tall: number; tile: (x: string, on: boolean) => React.ReactNode; sel: string[]; onPick: (x: string) => void }) {
  const window = useWindowDimensions().width, [w, setW] = useState(Math.min(window - 36, 976)), gap = 10;
  const n = Math.max(2, Math.floor((w + gap) / (min + gap))), each = Math.floor((w - gap * (n - 1)) / n);
  return (
    <View onLayout={(e) => { const got = e.nativeEvent.layout.width; if (got > 0) setW(got); }} style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
      {items.map((x) => {
        const on = sel.includes(x), color = LOOK[x]?.[1] ?? '#9C7BFF';
        return (
          <Pressable key={x} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={x} onPress={() => onPick(x)}
            style={({ pressed, hovered }: any) => ({ width: each, height: tall, borderRadius: 20, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10, overflow: 'hidden', backgroundColor: on ? C.amber : sink(color, hovered ? 0.36 : 0.24), opacity: pressed ? 0.75 : 1 })}>
            {tile(x, on)}
            {on && <Icon name="checkmark" size={18} color={C.onAmber} />}
          </Pressable>
        );
      })}
    </View>
  );
}
function Part({ title, count, i, children }: { title: string; count: number; i: number; children: React.ReactNode }) {
  return (
    <Enter i={i} style={{ marginTop: 32 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
        <Text accessibilityRole="header" style={{ color: C.text, fontSize: 20, fontFamily: F.displayB }}>{title}</Text>
        {count > 0 && <Text style={{ color: C.amber, fontSize: 14, fontWeight: '700' }}>{count} picked</Text>}
      </View>
      {children}
    </Enter>
  );
}

/** `onBack`: leaves without changing anything. `first`: nothing has been chosen yet, so it can also be skipped. */
export function Onboarding({ initial, first, onDone, onSkip, onBack }: { initial?: Prefs | null; first?: boolean; onDone: (p: Prefs) => void; onSkip: () => void; onBack: () => void }) {
  const wide = useWindowDimensions().width >= 760;
  const [languages, setLanguages] = useState<string[]>(initial?.languages || []);
  const [genres, setGenres] = useState<string[]>(initial?.genres || []);
  const [artists, setArtists] = useState<string[]>(initial?.artists || []);
  const [typed, setTyped] = useState('');
  const withTyped = (more: string) => more.split(',').map((x) => x.trim()).filter(Boolean).reduce((all, x) => (has(all, x) ? all : [...all, x]), artists);
  const all = withTyped(typed), total = languages.length + genres.length + all.length;
  const now = JSON.stringify([languages, genres, all].map((x) => [...x].sort())), before = JSON.stringify([initial?.languages, initial?.genres, initial?.artists].map((x) => [...(x || [])].sort()));
  const ready = first ? total > 0 : now !== before;
  // the browser's and the phone's own Back leave this page too, instead of the app; at the very start they do what they always do
  const leave = useRef(onBack);
  useEffect(() => { leave.current = onBack; });
  useEffect(() => (first ? undefined : pushBack(() => leave.current())), [first]);
  const ideas = useMemo(() => (languages.length ? languages : ['Hindi', 'English', 'Punjabi']).flatMap((l) => KNOWN[l] || []).filter((x) => !has(artists, x)).slice(0, wide ? 12 : 8), [languages, artists, wide]);
  const add = (x: string) => { setArtists(withTyped(x)); setTyped(''); };
  const pill = { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderRadius: 14 } as const;
  return (
    <View style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: wide ? 32 : 18, paddingTop: wide ? 28 : 12, paddingBottom: 140, maxWidth: 1040, width: '100%', alignSelf: 'center' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={first ? 'Back to sign in' : 'Back'} onPress={onBack} hitSlop={8}
          style={({ pressed, hovered }: any) => [glass, { height: 48, minWidth: 48, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingLeft: 12, paddingRight: 18, borderRadius: 24, opacity: pressed ? 0.7 : hovered ? 0.88 : 1 }]}>
          <Icon name="chevron-back" size={22} color={C.text} />
          <Text style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>{first ? 'Sign in' : 'Back'}</Text>
        </Pressable>
        <Text accessibilityRole="header" style={{ color: C.text, fontSize: wide ? 44 : 32, lineHeight: wide ? 50 : 38, fontFamily: F.display, letterSpacing: -1, marginTop: 22 }}>{first ? 'What do you like to listen to?' : 'Your tastes'}</Text>
        <Text style={{ color: C.dim, fontSize: 16, lineHeight: 23, marginTop: 8 }}>{first ? 'Pick a few and we’ll build your Home from them. You can change this any time.' : 'Your Home is built from these.'}</Text>
        <Part title="Languages" count={languages.length} i={1}>
          <Tiles items={LANGUAGES} min={wide ? 180 : 150} tall={68} sel={languages} onPick={(x) => setLanguages(toggle(languages, x))} tile={(x, on) => (
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: on ? C.onAmber : C.text, fontSize: 18, lineHeight: 26, fontWeight: '700' }}>{OWN[x] ?? x}</Text>
              {OWN[x] !== x && <Text numberOfLines={1} style={{ color: on ? C.onAmber : C.dim, fontSize: 13 }}>{x}</Text>}
            </View>
          )} />
        </Part>
        <Part title="Genres & moods" count={genres.length} i={2}>
          <Tiles items={GENRES} min={wide ? 180 : 150} tall={56} sel={genres} onPick={(x) => setGenres(toggle(genres, x))} tile={(x, on) => (
            <>
              <Icon name={LOOK[x]?.[0] ?? 'musical-notes-outline'} size={20} color={on ? C.onAmber : LOOK[x]?.[1] ?? C.dim} />
              <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, color: on ? C.onAmber : C.text, fontSize: 15, fontWeight: '700' }}>{x}</Text>
            </>
          )} />
        </Part>
        <Part title="Favourite artists" count={artists.length} i={3}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field value={typed} onChangeText={(x) => (/,\s*$/.test(x) ? add(x) : setTyped(x))} onSubmitEditing={() => add(typed)} submitBehavior="submit" returnKeyType="done" accessibilityLabel="Add an artist" placeholder="Type a name" style={{ flex: 1, minWidth: 0, fontSize: 16, minHeight: 52 }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Add this artist" disabled={!typed.trim()} onPress={() => add(typed)}
              style={({ pressed }) => ({ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.amber, opacity: !typed.trim() ? 0.35 : pressed ? 0.7 : 1 })}>
              <Icon name="add" size={22} color={C.onAmber} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {artists.map((x) => (
              <Pressable key={x} accessibilityRole="button" accessibilityLabel={`Remove ${x}`} onPress={() => setArtists(artists.filter((y) => y !== x))} style={({ pressed }) => ({ ...pill, backgroundColor: C.amber, opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ color: C.onAmber, fontSize: 14, fontWeight: '700' }}>{x}</Text><Icon name="close" size={16} color={C.onAmber} />
              </Pressable>
            ))}
            {ideas.map((x) => (
              <Pressable key={x} accessibilityRole="button" accessibilityLabel={`Add ${x}`} onPress={() => setArtists([...artists, x])} style={({ pressed, hovered }: any) => ({ ...pill, borderWidth: 1, borderColor: 'rgba(247,241,255,0.22)', backgroundColor: hovered || pressed ? 'rgba(247,241,255,0.1)' : 'transparent' })}>
                <Icon name="add" size={16} color={C.dim} /><Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>{x}</Text>
              </Pressable>
            ))}
          </View>
        </Part>
      </ScrollView>
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 14, right: 14, bottom: 14, alignItems: 'center' }}>
        <Glass style={{ width: '100%', maxWidth: 976, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 36, paddingLeft: 22, paddingRight: 10, paddingVertical: 10 }}>
          <Text accessibilityLiveRegion="polite" numberOfLines={1} style={{ flex: 1, minWidth: 0, color: C.text, fontSize: 15, fontWeight: '600' }}>{total ? `${total} picked` : 'Nothing picked'}</Text>
          <Pressable accessibilityRole="button" onPress={first ? onSkip : onBack} style={({ pressed, hovered }: any) => ({ height: 52, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 18, backgroundColor: hovered || pressed ? 'rgba(247,241,255,0.1)' : 'transparent' })}>
            <Text style={{ color: C.text, fontSize: 15, fontWeight: '700' }}>{first ? 'Skip' : 'Cancel'}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={!ready} aria-disabled={!ready} onPress={() => onDone({ languages, genres, artists: all })}
            style={({ pressed }) => ({ height: 52, justifyContent: 'center', paddingHorizontal: wide ? 28 : 20, borderRadius: 20, backgroundColor: C.green, opacity: !ready ? 0.4 : pressed ? 0.8 : 1 })}>
            <Text style={{ color: '#1A0F14', fontSize: 15, fontWeight: '800' }}>{first ? 'Build my Home' : 'Save'}</Text>
          </Pressable>
        </Glass>
      </View>
    </View>
  );
}
