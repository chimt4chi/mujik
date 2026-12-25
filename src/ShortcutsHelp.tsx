import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Enter } from './motion';
import { HELP, TOUCH } from './shortcuts';
import { C, F, IconBtn } from './ui';
import { useVideosOn } from './video';

/** The list of shortcuts, opened with ? or from the menu: keys, or on a phone (`touch`) what a finger can do. */
export function ShortcutsHelp({ touch, onClose }: { touch?: boolean; onClose: () => void }) {
  const videos = useVideosOn();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Enter y={24} scale={0.96} ms={300} style={{ width: '100%', maxWidth: 720, maxHeight: '100%' }}>
        <Pressable onPress={() => {}} style={{ flexShrink: 1, backgroundColor: C.panel, borderRadius: 24, overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 24, paddingRight: 12, paddingTop: 14 }}>
            <Text style={{ color: C.text, fontSize: 22, fontFamily: F.display }}>{touch ? 'Shortcuts' : 'Keyboard shortcuts'}</Text>
            <IconBtn name="close" size={24} color={C.text} onPress={onClose} />
          </View>
          <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 40, paddingHorizontal: 24, paddingBottom: 24 }}>
            {(touch ? TOUCH : HELP).map(([title, rows]) => (
              <View key={title} style={{ flexGrow: 1, flexBasis: 270 }}>
                <Text style={{ color: C.amber, fontSize: 13, fontWeight: '800', marginTop: 14, marginBottom: 4 }}>{title}</Text>
                {rows.filter(([what]) => videos || what !== 'Video').map(([what, keys]) => (
                  <View key={what} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 38 }}>
                    <Text style={{ color: C.text, fontSize: 15 }}>{what}</Text>
                    <View style={{ flexDirection: 'row', gap: 5 }}>
                      {keys.map((k) => <Text key={k} style={{ color: C.text, fontSize: 13, fontWeight: '700', textAlign: 'center', minWidth: 28, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, overflow: 'hidden', backgroundColor: 'rgba(247,241,255,0.1)' }}>{k}</Text>)}
                    </View>
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
        </Pressable>
        </Enter>
      </Pressable>
    </Modal>
  );
}
