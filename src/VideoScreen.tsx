/** Desktop: the video in place of the page. The player itself lives at the root (so the song never restarts); this only makes room
 * for it. On the phone the full-screen player does that instead. */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { pushBack } from './back';
import { Loader } from './loading';
import { useStore } from './store';
import { Art, C, F, IconBtn } from './ui';
import { Rect, setVideoOpen, setVideoRect, useVideoReady } from './video';

export function VideoScreen() {
  const { current, playing } = useStore('current', 'playing');
  const ready = useVideoReady();
  const [box, setBox] = useState<Rect | null>(null);
  const area = useRef<React.ComponentRef<typeof View>>(null);
  const measure = () => {
    const put = (x: number, y: number, w: number, h: number) => {
      if (w < 2 || h < 2) return;
      // the largest 16:9 picture that fits, centred; YouTube needs at least 200 tall
      const vw = Math.min(w, (h * 16) / 9), vh = Math.max(200, (vw * 9) / 16);
      const r = { x: Math.round(x + (w - vw) / 2), y: Math.round(y + Math.max(0, h - vh) / 2), w: Math.round(vw), h: Math.round(vh) };
      setBox(r); setVideoRect(r);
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
    <View style={[StyleSheet.absoluteFill, { zIndex: 6, backgroundColor: C.bg, padding: 16, gap: 12, borderRadius: 38, overflow: 'hidden' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: C.text, fontSize: 24, fontFamily: F.display, letterSpacing: -0.6 }}>{current?.title}</Text>
          <Text numberOfLines={1} style={{ color: C.dim, fontSize: 14 }}>{current?.artist}</Text>
        </View>
        <IconBtn name="close" size={24} color={C.text} onPress={() => setVideoOpen(false)} />
      </View>
      <View ref={area} onLayout={measure} style={{ flex: 1, minHeight: 0, alignItems: 'center', justifyContent: 'center' }}>
        {current && box && <Art uri={current.art} seed={current.title} by={current.artist} size={Math.min(box.h, box.w)} radius={24} />}
        {!ready && playing && <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Loader size={40} /></View>}
      </View>
    </View>
  );
}
