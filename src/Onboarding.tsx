import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Enter } from './motion';
import { C, F, Field, Pill } from './ui';
import { GENRES, LANGUAGES, Prefs } from './prefs';

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

/** First-launch taste picker (also reused from Home to edit). */
export function Onboarding({ initial, onDone, onSkip }: { initial?: Prefs | null; onDone: (p: Prefs) => void; onSkip?: () => void }) {
  const [languages, setLanguages] = useState<string[]>(initial?.languages || []);
  const [genres, setGenres] = useState<string[]>(initial?.genres || []);
  const [artists, setArtists] = useState((initial?.artists || []).join(', '));
  const names = artists.split(',').map((a) => a.trim()).filter(Boolean);
  const ready = languages.length + genres.length + names.length > 0;
  const group = (title: string, items: string[], sel: string[], set: (v: string[]) => void) => (
    <Enter i={title === 'Languages' ? 2 : 4} style={{ marginTop: 28 }}>
      <Text style={{ color: C.text, fontSize: 19, fontFamily: F.displayB, marginBottom: 12 }}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items.map((x) => <Pill key={x} label={x} active={sel.includes(x)} onPress={() => set(toggle(sel, x))} />)}
      </View>
    </Enter>
  );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <Text style={{ color: C.text, fontSize: 36, fontFamily: F.display, letterSpacing: -1 }}>What do you like to listen to?</Text>
      <Text style={{ color: C.dim, fontSize: 15, marginTop: 8 }}>Pick a few and we’ll build your Home from them. You can change this any time.</Text>
      {group('Languages', LANGUAGES, languages, setLanguages)}
      {group('Genres & moods', GENRES, genres, setGenres)}
      <View style={{ marginTop: 28 }}>
        <Text style={{ color: C.text, fontSize: 19, fontFamily: F.displayB, marginBottom: 12 }}>Favourite artists</Text>
        <Field value={artists} onChangeText={setArtists} placeholder="e.g. Arijit Singh, The Weeknd, Diljit Dosanjh" />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 32 }}>
        <Pressable disabled={!ready} onPress={() => onDone({ languages, genres, artists: names })}
          style={{ backgroundColor: C.green, opacity: ready ? 1 : 0.4, borderRadius: 18, paddingHorizontal: 30, paddingVertical: 16 }}>
          <Text style={{ color: '#1A0F14', fontWeight: '800' }}>Build my Home</Text>
        </Pressable>
        {onSkip && <Pressable onPress={onSkip}><Text style={{ color: C.dim, fontWeight: '700' }}>Skip</Text></Pressable>}
      </View>
    </ScrollView>
  );
}