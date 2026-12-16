/** Loading states: a small bouncing-bars loader and soft pulsing placeholders, instead of "Loading…" text. */
import React, { useEffect, useState } from 'react';
import { Animated, DimensionValue, Easing, Platform, View } from 'react-native';

const NATIVE = Platform.OS !== 'web';

function useLoop(ms: number, delay = 0) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const step = (toValue: number) => Animated.timing(v, { toValue, duration: ms, easing: Easing.inOut(Easing.ease), useNativeDriver: NATIVE });
    const loop = Animated.sequence([Animated.delay(delay), Animated.loop(Animated.sequence([step(1), step(0)]))]);
    loop.start();
    return () => loop.stop();
  }, [v, ms, delay]);
  return v;
}

function Bar({ i, size, color }: { i: number; size: number; color: string }) {
  const v = useLoop(380, i * 110);
  return <Animated.View style={{ width: size / 6, height: size, borderRadius: size / 6, backgroundColor: color, transform: [{ scaleY: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] }} />;
}

export function Loader({ size = 28, color = '#FF6B5B' }: { size?: number; color?: string }) {
  return (
    <View accessibilityLabel="Loading" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: size / 8, height: size }}>
      {[0, 1, 2, 3].map((i) => <Bar key={i} i={i} size={size} color={color} />)}
    </View>
  );
}

/** A pulsing block that stands where content is about to appear. */
export function Ghost({ width = '100%', height, radius = 12 }: { width?: DimensionValue; height: number; radius?: number }) {
  const v = useLoop(800);
  return <Animated.View style={{ width, height, borderRadius: radius, backgroundColor: '#2B2142', opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }} />;
}

/** Home while the first songs are on their way. */
export function HomeGhost() {
  return (
    <View style={{ paddingHorizontal: 20, gap: 16 }}>
      <Ghost height={120} radius={28} />
      {[0, 1].map((row) => (
        <View key={row} style={{ gap: 14, marginTop: 8 }}>
          <Ghost width={200} height={22} />
          <View style={{ flexDirection: 'row', gap: 16, overflow: 'hidden' }}>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <View key={i} style={{ width: 160, gap: 10 }}><Ghost height={160} radius={24} /><Ghost width="80%" height={12} /><Ghost width="50%" height={10} /></View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

/** Lines of lyrics on their way. */
export function LinesGhost() {
  return (
    <View style={{ padding: 32, gap: 24, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
      {[78, 92, 64, 86, 70, 90, 58].map((w, i) => <Ghost key={i} width={`${w}%`} height={24} />)}
    </View>
  );
}
