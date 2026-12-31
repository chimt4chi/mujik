/** Frosted glass for the layers that float over a page (tabs, players, search field), the evening light behind the pages, and how much
 * room the floating layers take at the bottom. */
import React, { useSyncExternalStore } from 'react';
import { Platform, StyleProp, StyleSheet, View, ViewProps, ViewStyle, useWindowDimensions } from 'react-native';

const WEB = Platform.OS === 'web';
const asks = (q: string) => WEB && typeof window !== 'undefined' && !!window.matchMedia?.(q).matches;
/** Only browsers can blur what lies behind; elsewhere, and for those who asked for less see-through, the pane is nearly solid so that its
 * labels stay readable over anything. */
const CLEAR = WEB && typeof CSS !== 'undefined' && (CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)')) && !asks('(prefers-reduced-transparency: reduce)');
const pane = (CLEAR ? {
  backgroundColor: 'rgba(38,16,46,0.58)', backgroundImage: 'linear-gradient(160deg, rgba(255,255,255,0.17), rgba(255,255,255,0.04) 45%, rgba(255,255,255,0.09))',
  backdropFilter: 'blur(22px) saturate(170%)', WebkitBackdropFilter: 'blur(22px) saturate(170%)',
  borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.4), 0 14px 34px rgba(8,3,18,0.45)',
} : {
  backgroundColor: 'rgba(52,31,66,0.96)', backgroundImage: 'linear-gradient(160deg, rgba(255,255,255,0.13), rgba(255,255,255,0.02) 45%, rgba(255,255,255,0.06))',
  borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', boxShadow: '0 10px 26px rgba(8,3,18,0.45)',
}) as object as ViewStyle;

export function Glass({ style, ...rest }: Omit<ViewProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  return <View {...rest} style={[pane, style]} />;
}
/** The same look, for things that are not plain boxes (buttons). */
export const glass = pane;

/* ---------- Room for the floating layers ---------- */
let floor = 0;
const subs = new Set<() => void>();
/** How far the floating layers reach up from the bottom of the page. */
export const setFloor = (h: number) => { h = Math.round(h); if (h !== floor) { floor = h; subs.forEach((f) => f()); } };
/** What a scrolling page leaves free at its end, so that its last line can be brought above the floating layers. */
export const useFloor = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => floor, () => 0);

/* ---------- The light behind the pages ---------- */
export function Aurora() {
  const { width } = useWindowDimensions(), wide = width >= 900, k = width / (wide ? 1280 : 390);
  const blobs: [number, number, number, number, string][] = wide
    ? [[-160, -260, 860, 700, 'rgba(255,107,91,0.38)'], [560, -240, 880, 720, 'rgba(156,123,255,0.38)'], [260, 420, 900, 620, 'rgba(255,181,71,0.2)']]
    : [[-120, -140, 460, 420, 'rgba(255,107,91,0.46)'], [170, -60, 380, 380, 'rgba(156,123,255,0.4)'], [-80, 560, 420, 420, 'rgba(255,181,71,0.24)']];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {blobs.map(([x, y, w, h, c]) => <View key={c} style={{ position: 'absolute', left: x * k, top: y, width: w * k, height: h, backgroundImage: `radial-gradient(closest-side, ${c}, ${c.replace(/[\d.]+\)$/, (a) => `${(parseFloat(a) * 0.36).toFixed(3)})`)} 55%, ${c.replace(/[\d.]+\)$/, '0)')})` } as object} />)}
    </View>
  );
}
/** Corners of a row in a group of rows: the outer ones are large. */
export const rowShape = (first: boolean, last: boolean): ViewStyle => ({
  borderTopLeftRadius: first ? 26 : 8, borderTopRightRadius: first ? 26 : 8, borderBottomLeftRadius: last ? 26 : 8, borderBottomRightRadius: last ? 26 : 8,
});
