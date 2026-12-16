/** The video's own screen. The player itself lives at the root (so the song never restarts); this page only makes room for it. */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { pushBack } from './back';
import { useStore } from './store';
import { C, F, IconBtn } from './ui';
import { setVideoOpen, setVideoRect, setVideoVeil } from './video';

export function VideoScreen() {
  const { current, playing, position, duration } = useStore();
  // count every start, seek and change of cut; the video stays covered for a few seconds after each
  const last = useRef(position);
  const jumps = useRef(0);
  if (Math.abs(position - last.current) > 2) jumps.current++;
  last.current = position;
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    if (!playing) return;
    const t = setTimeout(() => setSettled(true), 4000);
    return () => clearTimeout(t);
  }, [playing, current?.id, Math.round(duration), jumps.current]);
  useEffect(() => { setVideoVeil(playing && settled ? null : current?.art || ''); }, [playing, settled, current?.art]);
  useEffect(() => () => setVideoVeil(null), []);
  const area = useRef<React.ComponentRef<typeof View>>(null);
  const measure = () => {
    const put = (x: number, y: number, w: number, h: number) => {
      if (w < 2 || h < 2) return;
      // the largest 16:9 picture that fits, centred; YouTube needs at least 200 tall
      const vw = Math.min(w, (h * 16) / 9), vh = Math.max(200, (vw * 9) / 16);
      setVideoRect({ x: Math.round(x + (w - vw) / 2), y: Math.round(y + Math.max(0, h - vh) / 2), w: Math.round(vw), h: Math.round(vh) });
    };
    if (Platform.OS === 'web') {
      const r = (area.current as unknown as HTMLElement | null)?.getBoundingClientRect();
      if (r) put(r.left, r.top, r.width, r.height);
    } else area.current?.measureInWindow(put);
  };
  useEffect(() => pushBack(() => setVideoOpen(false)), []);
  useEffect(() => {
    measure();
    if (Platform.OS !== 'web') return () => setVideoRect(null);
    const watch = new ResizeObserver(measure);
    watch.observe(area.current as unknown as Element);
    window.addEventListener('resize', measure);
    return () => { watch.disconnect(); window.removeEventListener('resize', measure); setVideoRect(null); };
  }, []);
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 6, backgroundColor: C.bg, padding: 16, gap: 12 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: C.text, fontSize: 24, fontFamily: F.display, letterSpacing: -0.6 }}>{current?.title}</Text>
          <Text numberOfLines={1} style={{ color: C.dim, fontSize: 14 }}>{current?.artist}</Text>
        </View>
        <IconBtn name="close" size={24} color={C.text} onPress={() => setVideoOpen(false)} />
      </View>
      <View ref={area} onLayout={measure} style={{ flex: 1, minHeight: 0 }} />
    </View>
  );
}
