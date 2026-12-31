/** Everything that is set once and then left alone. One plain row for each thing, what it does on the left and its control on the right,
 * in sections whose names stand beside them where there is room. The menus only hold places to go. */
import React, { createContext, useContext, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { signOut, useAuth, userLabel } from './auth';
import { Icon } from './icon';
import { openLegal } from './Legal';
import { LOOKS, LOOK_KEYS, setLook, useLook } from './looks';
import { Weights } from './meaning';
import { SungLine } from './sung';
import { useFloor } from './glass';
import { C, F, IconName, Signature, Toggle } from './ui';
import { checkNow, updateLabel } from './updates';
import { setVideosOn, useVideosOn } from './video';

/** Room for the sections' names beside their rows. */
const Beside = createContext(false);
const LINE = 'rgba(247,241,255,0.09)';

function Section({ title, first, children }: { title: string; first?: boolean; children: React.ReactNode }) {
  const beside = useContext(Beside);
  return (
    <View style={beside ? { flexDirection: 'row', gap: 32, paddingVertical: 22, borderTopWidth: first ? 0 : 1, borderTopColor: LINE } : { paddingTop: first ? 6 : 26 }}>
      <Text accessibilityRole="header" style={{ color: C.text, fontSize: beside ? 18 : 20, fontFamily: F.displayB, ...(beside ? { width: 190, paddingTop: 14 } : { marginBottom: 4 }) }}>{title}</Text>
      <View style={beside ? { flex: 1, minWidth: 0 } : undefined}>{children}</View>
    </View>
  );
}
const Words = ({ label, about }: { label: string; about?: string }) => (
  <View style={{ flex: 1, minWidth: 0 }}>
    <Text style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    {!!about && <Text style={{ color: C.dim, fontSize: 14, lineHeight: 20, marginTop: 2 }}>{about}</Text>}
  </View>
);
/** `does`: what pressing it does, in a word, for the button at its end; where there is little room an arrow stands there. */
function Row({ icon, label, about, does, toggle, onPress }: { icon: IconName; label: string; about?: string; does?: string; /** a switch, and how it stands */ toggle?: boolean; onPress: () => void }) {
  const beside = useContext(Beside);
  return (
    <Pressable accessibilityRole={toggle === undefined ? 'button' : 'switch'} aria-checked={toggle} accessibilityLabel={label} onPress={onPress}
      style={({ pressed, hovered }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 60, marginHorizontal: -14, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, backgroundColor: pressed || hovered ? 'rgba(247,241,255,0.06)' : 'transparent' })}>
      {!beside && <Icon name={icon} size={22} color={C.dim} />}
      <Words label={label} about={about} />
      {toggle !== undefined ? <Toggle on={toggle} /> : beside ? <Pill text={does!} /> : <Icon name="chevron-forward" size={18} color={C.dim} />}
    </Pressable>
  );
}
const Pill = ({ text }: { text: string }) => (
  <View style={{ minWidth: 92, height: 36, paddingHorizontal: 18, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(247,241,255,0.34)', alignItems: 'center', justifyContent: 'center' }}>
    <Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>{text}</Text>
  </View>
);

const SAMPLE = 'Every word in its own time', NONE: Weights = [], TIMES = [0.3, 0.8, 1.3, 1.6, 1.95, 2.45];
/** How the lyrics move: a line that keeps singing itself in the chosen way, and the choices under it. */
function LyricsLook() {
  const look = useLook();
  return (
    <View style={{ paddingVertical: 10 }}>
      <Words label="Lyrics animation" about={LOOKS[look].about} />
      <View aria-hidden pointerEvents="none" style={{ flexDirection: 'row', marginTop: 14, paddingHorizontal: 22, paddingVertical: 26, borderRadius: 26, backgroundColor: C.row }}>
        <SungLine key={look} text={SAMPLE} weights={NONE} on start={0} span={3.2} pace={0.1} words={TIMES} ends={3} size={24} line={33} look={look} demo={4.2} />
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="Lyrics animation" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
        {LOOK_KEYS.map((k) => {
          const on = k === look;
          return (
            <Pressable key={k} accessibilityRole="radio" aria-checked={on} accessibilityLabel={`${LOOKS[k].name}. ${LOOKS[k].about}`} onPress={() => setLook(k)}
              style={({ hovered, pressed }: any) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 14, borderWidth: 1, borderColor: on ? C.amber : 'rgba(247,241,255,0.22)', backgroundColor: on ? C.amber : hovered || pressed ? 'rgba(247,241,255,0.1)' : 'transparent' })}>
              <Text style={{ color: on ? C.onAmber : C.text, fontSize: 14, fontWeight: '700' }}>{LOOKS[k].name}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Settings({ version, wide, notify, onEditTastes, onShortcuts, onBug, onGet }: { version: string; wide: boolean; notify: (m: string) => void; onEditTastes: () => void; onShortcuts: () => void; onBug: () => void; onGet: () => void }) {
  const { auth } = useAuth(), who = userLabel(auth?.user), videos = useVideosOn(), floor = useFloor();
  const [checking, setChecking] = useState(false), [beside, setBeside] = useState(wide);
  const check = async () => { if (checking) return; setChecking(true); const m = await checkNow(); setChecking(false); notify(m); };
  return (
    <ScrollView showsVerticalScrollIndicator={false} onLayout={(e) => { const w = e.nativeEvent.layout.width; if (w > 0) setBeside(w >= 760); }}
      contentContainerStyle={{ paddingHorizontal: beside ? 32 : 18, paddingTop: wide ? 28 : 14, paddingBottom: 32 + floor, width: '100%', maxWidth: 1040, alignSelf: 'center' }}>
      <Text accessibilityRole="header" style={{ color: C.text, fontSize: 34, fontFamily: F.display, letterSpacing: -0.6, marginBottom: 14 }}>Settings</Text>
      <Beside.Provider value={beside}>
        <Section title="Account" first>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#1A0F14', fontSize: 18, fontFamily: F.display }}>{(who[0] || 'M').toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: C.text, fontSize: 16, fontWeight: '600' }}>{who}</Text>
              <Text style={{ color: C.dim, fontSize: 14, marginTop: 2 }}>Signed in</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Sign out" hitSlop={6} onPress={() => { void signOut(); }} style={({ pressed, hovered }: any) => ({ borderRadius: 18, backgroundColor: hovered || pressed ? 'rgba(247,241,255,0.12)' : 'transparent' })}>
              <Pill text="Sign out" />
            </Pressable>
          </View>
        </Section>
        <Section title="Music">
          <Row icon="options-outline" label="Your tastes" about="Languages, genres and artists for your home page" does="Edit" onPress={onEditTastes} />
          <Row icon="videocam-outline" label="Music videos" about="Show a video button for songs that have one" toggle={videos} onPress={() => setVideosOn(!videos)} />
        </Section>
        <Section title="Lyrics"><LyricsLook /></Section>
        <Section title="Help">
          <Row icon={wide ? 'keypad-outline' : 'flash-outline'} label={wide ? 'Keyboard shortcuts' : 'Shortcuts'} about={wide ? 'Play, skip and search without the mouse' : 'Quick taps and swipes'} does="View" onPress={onShortcuts} />
          <Row icon="flag-outline" label="Report a bug" about="Tell us what went wrong" does="Report" onPress={onBug} />
        </Section>
        <Section title="About">
          {Platform.OS === 'web' ? <Row icon="cloud-download-outline" label="Get the app" about="For Android, TV, computers and iPhone" does="Get" onPress={onGet} />
            : <Row icon="cloud-download-outline" label={checking ? 'Checking…' : 'Check for updates'} does="Check" onPress={() => { void check(); }} />}
          <Row icon="information-circle-outline" label="Disclaimer" about="Who the music belongs to, and using Mujik" does="Read" onPress={openLegal} />
          <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingVertical: 10, paddingLeft: beside ? 0 : 38 }}><Words label="Version" about={`Mujik ${version} · ${updateLabel()}`} /></View>
        </Section>
      </Beside.Provider>
      <Signature style={{ marginTop: 18 }} />
    </ScrollView>
  );
}
