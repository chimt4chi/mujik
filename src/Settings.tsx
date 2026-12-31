/** Everything that is set once and then left alone, in groups; the menus only hold places to go. */
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { signOut, useAuth, userLabel } from './auth';
import { Icon } from './icon';
import { openLegal } from './Legal';
import { LOOKS, LOOK_KEYS, Look, setLook, useLook } from './looks';
import { Weights } from './meaning';
import { SungLine } from './sung';
import { useFloor } from './glass';
import { C, F, IconName, Signature, Toggle } from './ui';
import { checkNow, updateLabel } from './updates';
import { setVideosOn, useVideosOn } from './video';

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <Text accessibilityRole="header" style={{ color: C.text, fontSize: 19, fontFamily: F.displayB, marginBottom: 10, marginLeft: 6 }}>{title}</Text>
      <View style={{ backgroundColor: C.row, borderRadius: 28, padding: 6 }}>{children}</View>
    </View>
  );
}
function Item({ icon, label, about, toggle, onPress }: { icon: IconName; label: string; about?: string; /** a switch, and how it stands */ toggle?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole={toggle === undefined ? 'button' : 'switch'} aria-checked={toggle} accessibilityLabel={label} onPress={onPress}
      style={({ pressed, hovered }: any) => ({ flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 22, backgroundColor: pressed || hovered ? 'rgba(247,241,255,0.07)' : 'transparent' })}>
      <Icon name={icon} size={22} color={C.dim} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: C.text, fontSize: 16, fontWeight: '700' }}>{label}</Text>
        {!!about && <Text style={{ color: C.dim, fontSize: 13, lineHeight: 18, marginTop: 2 }}>{about}</Text>}
      </View>
      {toggle === undefined ? <Icon name="chevron-forward" size={18} color={C.faint} /> : <Toggle on={toggle} />}
    </Pressable>
  );
}

const SAMPLE = 'Every word in its own time', NONE: Weights = [], TIMES = [0.3, 0.8, 1.3, 1.6, 1.95, 2.45];
/** A line that keeps singing itself, to see what the choice looks like. */
function LookChoice({ k, on }: { k: Look; on: boolean }) {
  const { name, about } = LOOKS[k];
  return (
    <Pressable accessibilityRole="radio" aria-checked={on} accessibilityLabel={`${name}. ${about}`} onPress={() => setLook(k)}
      style={({ hovered, pressed }: any) => ({ paddingHorizontal: 14, paddingVertical: 13, borderRadius: 18, borderWidth: 2, borderColor: on ? C.amber : 'transparent', backgroundColor: on ? 'rgba(255,181,71,0.09)' : hovered || pressed ? 'rgba(247,241,255,0.07)' : 'transparent' })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: on ? C.amber : C.text, fontSize: 16, fontWeight: '700' }}>{name}</Text>
          <Text style={{ color: C.dim, fontSize: 13, lineHeight: 18, marginTop: 2 }}>{about}</Text>
        </View>
        <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? C.amber : C.faint} />
      </View>
      <View aria-hidden pointerEvents="none" style={{ flexDirection: 'row', marginTop: 10 }}>
        <SungLine text={SAMPLE} weights={NONE} on start={0} span={3.2} pace={0.1} words={TIMES} ends={3} size={20} line={28} look={k} demo={4.2} />
      </View>
    </Pressable>
  );
}

export function Settings({ version, wide, notify, onEditTastes, onShortcuts, onBug, onGet }: { version: string; wide: boolean; notify: (m: string) => void; onEditTastes: () => void; onShortcuts: () => void; onBug: () => void; onGet: () => void }) {
  const { auth } = useAuth(), who = userLabel(auth?.user), videos = useVideosOn(), look = useLook(), floor = useFloor();
  const [checking, setChecking] = useState(false);
  const check = async () => { if (checking) return; setChecking(true); const m = await checkNow(); setChecking(false); notify(m); };
  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: wide ? 28 : 14, paddingBottom: 32 + floor, width: '100%', maxWidth: 720 }}>
      <Text accessibilityRole="header" style={{ color: C.text, fontSize: 34, fontFamily: F.display, letterSpacing: -0.6, marginLeft: 4 }}>Settings</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18, padding: 16, borderRadius: 32, backgroundColor: C.row }}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#1A0F14', fontSize: 20, fontFamily: F.display }}>{(who[0] || 'M').toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: C.dim, fontSize: 13 }}>Signed in as</Text>
          <Text numberOfLines={1} style={{ color: C.text, fontSize: 17, fontWeight: '700', marginTop: 1 }}>{who}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => { void signOut(); }} style={({ pressed, hovered }: any) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 14, backgroundColor: hovered || pressed ? 'rgba(247,241,255,0.16)' : 'rgba(247,241,255,0.09)' })}>
          <Text style={{ color: C.text, fontSize: 14, fontWeight: '700' }}>Sign out</Text>
        </Pressable>
      </View>

      <Group title="Music">
        <Item icon="options-outline" label="Your tastes" about="Languages, genres and artists for your home page" onPress={onEditTastes} />
        <Item icon="videocam-outline" label="Music videos" about="Show a video button for songs that have one" toggle={videos} onPress={() => setVideosOn(!videos)} />
      </Group>
      <Group title="Lyrics animation">
        <View accessibilityRole="radiogroup" style={{ gap: 2 }}>{LOOK_KEYS.map((k) => <LookChoice key={k} k={k} on={k === look} />)}</View>
      </Group>
      <Group title="Help">
        <Item icon={wide ? 'keypad-outline' : 'flash-outline'} label={wide ? 'Keyboard shortcuts' : 'Shortcuts'} onPress={onShortcuts} />
        <Item icon="flag-outline" label="Report a bug" onPress={onBug} />
      </Group>
      <Group title="About">
        {Platform.OS === 'web' ? <Item icon="cloud-download-outline" label="Get the app" about="For Android, TV, computers and iPhone" onPress={onGet} />
          : <Item icon="cloud-download-outline" label={checking ? 'Checking…' : 'Check for updates'} onPress={() => { void check(); }} />}
        <Item icon="information-circle-outline" label="Disclaimer" onPress={openLegal} />
      </Group>
      <Text style={{ color: C.dim, fontSize: 12, textAlign: 'center', marginTop: 22, marginBottom: 6 }}>Mujik {version} · {updateLabel()}</Text>
      <Signature />
    </ScrollView>
  );
}
