/** What Mujik is for, whom the music belongs to, and that the app comes without any promises: short on the sign-in page, in full from the menu. */
import React, { useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Enter } from './motion';
import { actFor, useKeys } from './shortcuts';
import { C, F, IconBtn } from './ui';

export const SHORT = 'Made for educational purposes only. The music belongs to its original owners. You use Mujik at your own risk.';
export const DISCLAIMER: [title: string, text: string][] = [
  ['What Mujik is for', 'Mujik is made for educational purposes only.'],
  ['The music belongs to its owners', 'Songs, videos, covers, lyrics and artist names belong to the artists, labels and other original owners. Mujik claims no rights to any of them.'],
  ['Mujik is independent', 'It is not run, sponsored or approved by YouTube, any record label or any artist.'],
  ['You use it at your own risk', 'Mujik is offered as it is, without any guarantee. You are responsible for how you use it, for following the law where you live, and for the terms of the services the music comes from. As far as the law allows, the developer is not responsible for how others use Mujik, or for any loss or damage that comes from using it.'],
];

let open = false;
const subs = new Set<() => void>();
const show = (on: boolean) => { open = on; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const openLegal = () => show(true);

/** Once in the app, whether or not somebody is signed in. */
export function Legal() {
  return useSyncExternalStore(subscribe, () => open, () => false) && <Page />;
}

function Page() {
  const close = () => show(false);
  useKeys((key) => { if (key === 'escape') close(); return key === 'escape' || !!actFor(key); }); // none of them reaches the player underneath
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <Pressable accessibilityLabel="Close" onPress={close} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Enter y={24} scale={0.96} ms={300} style={{ width: '100%', maxWidth: 520, maxHeight: '100%' }}>
        <Pressable onPress={() => {}} style={{ flexShrink: 1, backgroundColor: C.panel, borderRadius: 24, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 24, paddingRight: 12, paddingTop: 14 }}>
            <Text accessibilityRole="header" style={{ color: C.text, fontSize: 22, fontFamily: F.display }}>Disclaimer</Text>
            <IconBtn name="close" label="Close disclaimer" size={24} color={C.text} onPress={close} />
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 6, paddingBottom: 26, gap: 18 }}>
            {DISCLAIMER.map(([title, text]) => (
              <View key={title}>
                <Text style={{ color: C.text, fontSize: 16, fontWeight: '800', marginBottom: 4 }}>{title}</Text>
                <Text selectable style={{ color: C.dim, fontSize: 15, lineHeight: 22 }}>{text}</Text>
              </View>
            ))}
          </ScrollView>
        </Pressable>
        </Enter>
      </Pressable>
    </Modal>
  );
}
