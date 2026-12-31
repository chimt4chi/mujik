/** The opening: "developed with ♥ by Rohit", over the app while it loads underneath. A tap skips it. */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './icon';
import { Enter, Ring, Show } from './motion';
import { isTV, d } from './tv';
import { AppMark, C, F, NameWave, sky } from './ui';

const NAME = [...'Rohit'];
/** In a browser only when the tab is new: a page that is refreshed is not being opened. */
const opened = () => {
  if (Platform.OS !== 'web') return false;
  try { const before = sessionStorage.getItem('mujik.opened'); sessionStorage.setItem('mujik.opened', '1'); return !!before; } catch { return false; }
};

/** A heart that beats twice, like one does. */
function Beat({ size }: { size: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const step = (toValue: number, duration: number) => Animated.timing(v, { toValue, duration, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' });
    const a = Animated.sequence([Animated.delay(750), Animated.loop(Animated.sequence([step(1, 130), step(0.2, 130), step(0.8, 130), step(0, 260), Animated.delay(300)]), { iterations: 3 })]);
    a.start();
    return () => a.stop();
  }, [v]);
  return <Animated.View style={{ transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }] }}><Icon name="heart" size={size} color={C.green} /></Animated.View>;
}

export function Intro() {
  const [on, setOn] = useState(() => !opened());
  const [ring, setRing] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timers = [setTimeout(() => setRing(true), 260), setTimeout(() => setOn(false), isTV ? 1500 : 2600)];
    return () => timers.forEach(clearTimeout);
  }, [on]);
  const u = isTV ? d(130) / 100 : 1, mark = 92 * u;
  const word = { color: C.dim, fontSize: 17 * u, fontWeight: '600' as const };
  // a TV is busy with its first page: everything is there at once, and for a shorter time
  if (isTV) return !on ? null : (
    <View style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 100, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }]}>
      <AppMark size={mark} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 * u, marginTop: 34 * u }}><Text style={word}>developed with</Text><Icon name="heart" size={20 * u} color={C.green} /><Text style={word}>by</Text></View>
      <Text style={{ fontSize: 58 * u, lineHeight: 70 * u, fontFamily: F.display, letterSpacing: -1.5 * u, marginTop: 2 * u }}>{NAME.map((c, i) => <Text key={i} style={{ color: sky(i / (NAME.length - 1)) }}>{c}</Text>)}</Text>
    </View>
  );
  return (
    <Show on={on} scale={1.06} ms={620} style={[StyleSheet.absoluteFill, { zIndex: 100, elevation: 100 }]}>
      <Pressable accessibilityLabel="Developed with love by Rohit" focusable={false} onPress={() => setOn(false)} style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <View>
          {ring && <Ring size={mark} radius={mark * 0.24} color={C.amber} done={() => {}} />}
          <Enter tv y={0} scale={0.4} ms={620} spring><AppMark size={mark} /></Enter>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 * u, marginTop: 34 * u }}>
          <Enter tv delay={380}><Text style={word}>developed with</Text></Enter>
          <Enter tv delay={520} y={0} scale={0.2} spring><Beat size={20 * u} /></Enter>
          <Enter tv delay={640}><Text style={word}>by</Text></Enter>
        </View>
        <View style={{ flexDirection: 'row', marginTop: 2 * u }}>
          {NAME.map((c, i) => (
            <Enter key={i} tv delay={780 + i * 75} y={26 * u} scale={0.6} ms={520} spring>
              <Text style={{ color: sky(i / (NAME.length - 1)), fontSize: 58 * u, lineHeight: 70 * u, fontFamily: F.display, letterSpacing: -1.5 * u }}>{c}</Text>
            </Enter>
          ))}
        </View>
        <Enter tv delay={1100} y={0}><NameWave u={2.1 * u} wait={1100} /></Enter>
      </Pressable>
    </Show>
  );
}
