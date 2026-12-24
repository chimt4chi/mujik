/** Is this a television? The same app then shows the light, remote-controlled screens of src/TVApp.tsx. */
import { Dimensions, Platform } from 'react-native';

function onTV(): boolean {
  if (Platform.OS !== 'web') return !!Platform.isTV;
  if (typeof navigator === 'undefined') return false; // while the site is being built
  // ?tv=1 shows the TV screens in any browser, ?tv=0 goes back; remembered for the tab
  const asked = new URLSearchParams(location.search).get('tv');
  try {
    if (asked !== null) sessionStorage.setItem('mujik.tv', asked);
    const kept = asked ?? sessionStorage.getItem('mujik.tv');
    if (kept !== null) return kept === '1';
  } catch { /* storage switched off */ }
  return /Tizen.*TV|SMART-TV|SmartTV|Web0S|webOS\.TV|NetCast|Android TV|GoogleTV|BRAVIA|AFT[A-Z]|HbbTV|VIDAA/i.test(navigator.userAgent);
}
export const isTV = onTV();

const { width, height } = Dimensions.get('window');
/** TV screens are laid out on a 960 × 540 grid, which is what Android TV reports; TV browsers report 1280 or 1920 across. */
const scale = Math.max(width, height) / 960;
export const d = (n: number) => Math.round(n * scale);
