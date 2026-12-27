/** Asks before a new APK is installed or the app restarts into an update, says what is new, and shows how far the download of an APK is. The same window on phones and TVs. */
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Enter, Press } from './motion';
import { d, isTV } from './tv';
import { Focusable } from './tvfocus';
import { AppMark, C, F } from './ui';

const z = isTV ? d : (n: number) => n;
const LINES = isTV ? 3 : 5;

function Choice({ label, main, onPress }: { label: string; main?: boolean; onPress: () => void }) {
  const words = (on?: boolean) => <Text style={{ color: main || on ? '#1A0F14' : C.text, fontSize: z(15), fontWeight: '800', textAlign: 'center' }}>{label}</Text>;
  const look = { flex: 1, height: z(48), borderRadius: z(24), justifyContent: 'center', backgroundColor: main ? C.green : 'rgba(247,241,255,0.08)' } as const;
  return isTV
    ? <Focusable label={label} grab={main} onPress={onPress} style={look} focused={main ? undefined : { backgroundColor: C.text }}>{(on) => words(on)}</Focusable>
    : <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={look}>{words()}</Press>;
}

function News({ news }: { news: string[] }) {
  const { height } = useWindowDimensions();
  const lines = news.length > LINES + 1 ? LINES : news.length; // never "and 1 more"
  const list = (
    <View style={{ gap: z(9), padding: z(16) }}>
      <Text accessibilityRole="header" style={{ color: C.text, fontSize: z(15), fontFamily: F.displayB }}>What’s new</Text>
      {news.slice(0, lines).map((line) => (
        <View key={line} style={{ flexDirection: 'row', gap: z(10) }}>
          <View style={{ width: z(6), height: z(6), borderRadius: z(3), marginTop: z(7), backgroundColor: C.green }} />
          <Text style={{ flex: 1, color: '#D9CFEC', fontSize: z(14), lineHeight: z(20) }}>{line}</Text>
        </View>
      ))}
      {lines < news.length && <Text style={{ color: C.dim, fontSize: z(13), marginLeft: z(16) }}>and {news.length - lines} more</Text>}
    </View>
  );
  const look = { alignSelf: 'stretch', marginTop: z(16), borderRadius: z(18), backgroundColor: 'rgba(247,241,255,0.05)' } as const;
  // small phones and large letters: the list scrolls, the buttons stay on the screen. (On a TV it would take the remote's focus.)
  return isTV ? <View style={look}>{list}</View> : <ScrollView style={[look, { flexGrow: 0, maxHeight: height * 0.4 }]}>{list}</ScrollView>;
}

export function UpdateModal({ restarts, version, mb, news, progress, onLater, onUpdate }: { /** the update is here, and only needs a restart: false before it, true while it happens */ restarts?: boolean; version: string; mb: number; news: string[]; /** 0 to 1 while it is on its way */ progress: number | null; onLater: () => void; onUpdate: () => void }) {
  const percent = Math.round((progress ?? 0) * 100), apk = restarts === undefined;
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onLater}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: z(20), backgroundColor: 'rgba(8,5,14,0.72)' }}>
        <Pressable accessible={false} focusable={false} onPress={onLater} style={StyleSheet.absoluteFill} />
        <Enter tv y={24} scale={0.96} ms={300} style={{ width: '100%', maxWidth: z(isTV ? 460 : 380) }}>
          <View accessibilityViewIsModal style={{ alignItems: 'center', padding: z(24), borderRadius: z(28), backgroundColor: C.panel, borderWidth: 1, borderColor: 'rgba(247,241,255,0.1)' }}>
            <AppMark size={z(isTV ? 46 : 56)} />
            <Text accessibilityRole="header" style={{ color: C.text, fontSize: z(24), fontFamily: F.display, letterSpacing: -0.6, marginTop: z(12), textAlign: 'center' }}>{progress === null ? 'A new Mujik is ready' : percent < 100 ? 'Getting the new Mujik' : 'Almost there'}</Text>
            <Text style={{ color: C.amber, fontSize: z(13), fontWeight: '800', marginTop: z(4) }}>{[version && `Version ${version}`, mb > 0 && `${mb} MB`].filter(Boolean).join('  ·  ')}</Text>
            {news.length > 0 && <News news={news} />}
            {progress === null
              ? <Text style={{ color: C.dim, fontSize: z(13), lineHeight: z(19), textAlign: 'center', marginTop: z(14) }}>{apk ? 'Android asks you once more before it installs. You stay signed in.' : 'Mujik restarts for a moment, and your song goes on where it was.'}</Text>
              : (
                <View accessibilityRole="progressbar" aria-valuenow={percent} style={{ alignSelf: 'stretch', gap: z(8), marginTop: z(18) }}>
                  <View style={{ height: z(8), borderRadius: z(4), overflow: 'hidden', backgroundColor: '#4A3D6B' }}>
                    <View style={{ width: `${percent}%`, height: '100%', borderRadius: z(4), backgroundColor: C.green }} />
                  </View>
                  <Text style={{ color: C.dim, fontSize: z(13), textAlign: 'center' }}>{percent < 100 ? `${percent}%` : 'Android is asking you to install it.'}</Text>
                </View>
              )}
            <View style={{ flexDirection: 'row', alignSelf: 'stretch', gap: z(10), marginTop: z(18) }}>
              {progress === null
                ? <><Choice label="Later" onPress={onLater} /><Choice main label={apk ? 'Update' : restarts ? 'Restarting…' : 'Restart now'} onPress={() => { if (!restarts) onUpdate(); }} /></>
                : <Choice label="Hide" onPress={onLater} />}
            </View>
          </View>
        </Enter>
      </View>
    </Modal>
  );
}
