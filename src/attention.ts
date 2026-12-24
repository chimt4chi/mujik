/** Whether somebody is using the app right now: it is on screen and was touched in the last two minutes. */
import { AppState, DeviceEventEmitter, Platform } from 'react-native';

const FOR = 2 * 60_000;
let last = Date.now();
const back = new Set<() => void>();
export const onScreen = () => (Platform.OS === 'web' ? document.visibilityState === 'visible' : AppState.currentState === 'active');
export const attentive = () => onScreen() && Date.now() - last < FOR;
/** Somebody touched the app. */
export function touched() {
  const was = attentive();
  last = Date.now();
  if (!was && onScreen()) back.forEach((f) => f());
}
/** Calls `f` when somebody turns to the app again. */
export const onReturn = (f: () => void) => { back.add(f); return () => { back.delete(f); }; };

if (Platform.OS === 'web') {
  for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel']) window.addEventListener(e, touched, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (onScreen()) { last = 0; touched(); } });
} else {
  AppState.addEventListener('change', (s) => { if (s === 'active') { last = 0; touched(); } });
  DeviceEventEmitter.addListener('mujikKey', touched); // the TV's remote; touches are reported by App.tsx
}
