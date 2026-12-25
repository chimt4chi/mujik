/** Asks before a new APK is installed, and shows how far its download is. The same window on phones and TVs. */
import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Enter, Press } from './motion';
import { d, isTV } from './tv';
import { Focusable } from './tvfocus';
import { AppMark, C, F } from './ui';

const z = isTV ? d : (n: number) => n;

function Choice({ label, main, onPress }: { label: string; main?: boolean; onPress: () => void }) {
  const words = (on?: boolean) => <Text style={{ color: main || on ? '#1A0F14' : C.text, fontSize: z(15), fontWeight: '800', textAlign: 'center' }}>{label}</Text>;
  const look = { flex: 1, height: z(48), borderRadius: z(24), justifyContent: 'center', backgroundColor: main ? C.green : 'rgba(247,241,255,0.08)' } as const;
  return isTV
    ? <Focusable label={label} grab={main} onPress={onPress} style={look} focused={main ? undefined : { backgroundColor: C.text }}>{(on) => words(on)}</Focusable>
    : <Press accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={look}>{words()}</Press>;
}

export function UpdateModal({ version, mb, progress, onLater, onUpdate }: { version: string; mb: number; /** 0 to 1 while it is on its way */ progress: number | null; onLater: () => void; onUpdate: () => void }) {
  const percent = Math.round((progress ?? 0) * 100);
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onLater}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: z(20), backgroundColor: 'rgba(8,5,14,0.72)' }}>
        <Pressable accessible={false} focusable={false} onPress={onLater} style={StyleSheet.absoluteFill} />
        <Enter tv y={24} scale={0.96} ms={300} style={{ width: '100%', maxWidth: z(380) }}>
          <View accessibilityViewIsModal style={{ alignItems: 'center', padding: z(24), borderRadius: z(28), backgroundColor: C.panel, borderWidth: 1, borderColor: 'rgba(247,241,255,0.1)' }}>
            <AppMark size={z(64)} />
            <Text accessibilityRole="header" style={{ color: C.text, fontSize: z(24), fontFamily: F.display, letterSpacing: -0.6, marginTop: z(14), textAlign: 'center' }}>{progress === null ? 'A new Mujik is ready' : percent < 100 ? 'Getting the new Mujik' : 'Almost there'}</Text>
            <Text style={{ color: C.amber, fontSize: z(13), fontWeight: '800', marginTop: z(4) }}>{[version && `Version ${version}`, mb > 0 && `${mb} MB`].filter(Boolean).join('  ·  ')}</Text>
            {progress === null
              ? <Text style={{ color: C.dim, fontSize: z(14.5), lineHeight: z(21), textAlign: 'center', marginTop: z(12) }}>This one has to be installed. Android asks you once more, and you stay signed in.</Text>
              : (
                <View accessibilityRole="progressbar" aria-valuenow={percent} style={{ alignSelf: 'stretch', gap: z(10), marginTop: z(20) }}>
                  <View style={{ height: z(8), borderRadius: z(4), overflow: 'hidden', backgroundColor: '#4A3D6B' }}>
                    <View style={{ width: `${percent}%`, height: '100%', borderRadius: z(4), backgroundColor: C.green }} />
                  </View>
                  <Text style={{ color: C.dim, fontSize: z(14), textAlign: 'center' }}>{percent < 100 ? `${percent}%` : 'Android is asking you to install it.'}</Text>
                </View>
              )}
            <View style={{ flexDirection: 'row', alignSelf: 'stretch', gap: z(10), marginTop: z(22) }}>
              {progress === null
                ? <><Choice label="Later" onPress={onLater} /><Choice main label="Update" onPress={onUpdate} /></>
                : <Choice label="Hide" onPress={onLater} />}
            </View>
          </View>
        </Enter>
      </View>
    </Modal>
  );
}
