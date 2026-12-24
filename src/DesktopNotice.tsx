/** Tells the listener of an old Windows app, which is a window around the website, that there is a newer one. */
import React, { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Enter } from './motion';
import { C, F } from './ui';

const INSTALLER = 'https://github.com/chimt4chi/mujik/releases/download/desktop/Mujik-Setup.exe';

/** The Windows app from before it could update itself (1.1.65): it has to be installed once more by hand. */
function oldDesktop(): boolean {
  const m = /\bmujik[\w-]*\/(\d+)\.(\d+)\.(\d+).*\bElectron\//i.exec(navigator.userAgent);
  return !!m && Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3]) < 1_001_065;
}

export function DesktopNotice() {
  const [open, setOpen] = useState(oldDesktop);
  if (!open) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 20, right: 20, zIndex: 40 }}>
      <Enter y={-20} spring ms={500}>
        <View style={{ width: 330, padding: 20, borderRadius: 28, backgroundColor: C.cardHover, borderWidth: 1, borderColor: 'rgba(247,241,255,0.12)', gap: 8 }}>
          <Text style={{ color: C.text, fontSize: 18, fontFamily: F.displayB }}>New Mujik for Windows</Text>
          <Text style={{ color: C.dim, fontSize: 13.5, lineHeight: 19 }}>It has the new icon, and from now on it updates itself. Download it and open the file once.</Text>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 6, marginTop: 6 }}>
            <Pressable onPress={() => setOpen(false)} style={{ paddingHorizontal: 16, paddingVertical: 10 }}><Text style={{ color: C.dim, fontWeight: '700' }}>Later</Text></Pressable>
            <Pressable onPress={() => { void Linking.openURL(INSTALLER); setOpen(false); }} style={{ paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, backgroundColor: C.green }}>
              <Text style={{ color: '#1A0F14', fontWeight: '800' }}>Download</Text>
            </Pressable>
          </View>
        </View>
      </Enter>
    </View>
  );
}
