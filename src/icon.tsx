/**
 * The app's icons. Call sites use Ionicons names; the common ones are drawn with the thinner, rounder Feather set
 * (and Material Community where a solid shape is needed). Anything not listed falls back to Ionicons.
 */
import React from 'react';
import { Image, StyleProp, TextStyle } from 'react-native';
import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';

const FEATHER: Record<string, keyof typeof Feather.glyphMap> = {
  mic: 'mic', 'information-circle-outline': 'info', shuffle: 'shuffle', repeat: 'repeat', list: 'list', search: 'search', 'search-outline': 'search',
  'phone-portrait-outline': 'cast',
  'volume-high': 'volume-2', 'volume-low': 'volume-1', 'volume-mute': 'volume-x',
  'home-outline': 'home', home: 'home', 'heart-outline': 'heart', 'albums-outline': 'layers',
  'library-outline': 'book-open', library: 'book-open', 'stats-chart-outline': 'bar-chart-2', 'stats-chart': 'bar-chart-2',
  'videocam-outline': 'video', close: 'x', add: 'plus', checkmark: 'check', 'chevron-back': 'chevron-left', 'chevron-forward': 'chevron-right',
  'chevron-down': 'chevron-down', 'expand-outline': 'maximize-2', 'contract-outline': 'minimize-2',
  'share-outline': 'share', 'copy-outline': 'copy', 'link-outline': 'link', refresh: 'refresh-cw', 'menu-outline': 'menu', 'options-outline': 'sliders', 'language-outline': 'globe', 'log-out-outline': 'log-out', 'cloud-download-outline': 'download-cloud', 'download-outline': 'download',
};
const SOLID: Record<string, keyof typeof MaterialCommunityIcons.glyphMap> = {
  play: 'play', pause: 'pause', 'play-skip-back': 'skip-previous', 'play-skip-forward': 'skip-next', heart: 'heart',
};
/** Material's solid glyphs sit small inside their box, so they are drawn a little larger. */
const SOLID_SCALE = 1.2;

export function Icon({ name, size = 22, color, style }: { name: keyof typeof Ionicons.glyphMap; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  // lyrics: a tilted handheld mic, drawn for the app (assets/lyrics-mic.png)
  if (name === 'reader-outline') return <Image source={require('../assets/lyrics-mic.png')} tintColor={color} style={{ width: size, height: size }} />;
  if (FEATHER[name]) return <Feather name={FEATHER[name]} size={size * 0.95} color={color} style={style} />;
  if (SOLID[name]) return <MaterialCommunityIcons name={SOLID[name]} size={name === 'heart' ? size : size * SOLID_SCALE} color={color} style={style} />;
  return <Ionicons name={name} size={size} color={color} style={style} />;
}
