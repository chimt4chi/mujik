import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { C, Pill } from './ui';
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
    <View style={{ marginTop: 28 }}>
      <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 12 }}>{title}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items.map((x) => <Pill key={x} label={x} active={sel.includes(x)} onPress={() => set(toggle(sel, x))} />)}
      </View>
    </View>
  );
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, paddingBottom: 48, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <Text style={{ color: C.text, fontSize: 30, fontWeight: '900', letterSpacing: -0.6 }}>What do you like to listen to?</Text>
      <Text style={{ color: C.dim, fontSize: 15, marginTop: 8 }}>Pick a few and we’ll build your Home from them. You can change this any time.</Text>
      {group('Languages', LANGUAGES, languages, setLanguages)}
      {group('Genres & moods', GENRES, genres, setGenres)}
      <View style={{ marginTop: 28 }}>
        <Text style={{ color: C.text, fontSize: 18, fontWeight: '800', marginBottom: 12 }}>Favourite artists</Text>
        <TextInput value={artists} onChangeText={setArtists} placeholder="e.g. Arijit Singh, The Weeknd, Diljit Dosanjh" placeholderTextColor={C.faint}
          style={{ color: C.text, fontSize: 16, backgroundColor: '#2B2142', borderRadius: 6, paddingHorizontal: 14, paddingVertical: 12, outlineStyle: 'none' } as object} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 20, marginTop: 32 }}>
        <Pressable disabled={!ready} onPress={() => onDone({ languages, genres, artists: names })}
          style={{ backgroundColor: C.green, opacity: ready ? 1 : 0.4, borderRadius: 24, paddingHorizontal: 28, paddingVertical: 13 }}>
          <Text style={{ color: '#1A0F14', fontWeight: '800' }}>Build my Home</Text>
        </Pressable>
        {onSkip && <Pressable onPress={onSkip}><Text style={{ color: C.dim, fontWeight: '700' }}>Skip</Text></Pressable>}
      </View>
    </ScrollView>
  );
}