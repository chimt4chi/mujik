/**
 * The shortcuts on the app's icon: held down on an Android phone (made in plugins/withIconShortcuts.js), right-clicked for the
 * installed website (public/manifest.webmanifest). Each opens the app with an address that says where to go.
 */
import { useEffect, useRef } from 'react';
import { Linking, Platform } from 'react-native';

export type Door = 'play' | 'search' | 'liked';
const doorIn = (url?: string | null) => url?.match(/(?:^mujik:\/\/open\/|[?&]open=)(play|search|liked)\b/)?.[1] as Door | undefined;
let entered = false; // what the app was opened with counts once, also when the account changes

export function useDoor(fn: (d: Door) => void) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  useEffect(() => {
    const enter = (url?: string | null) => { const d = doorIn(url); if (d) ref.current(d); };
    const first = !entered;
    entered = true;
    if (Platform.OS === 'web') {
      if (!first || !doorIn(location.href)) return;
      enter(location.href);
      const url = new URL(location.href);
      url.searchParams.delete('open'); // a refresh stays where it is
      history.replaceState(history.state, '', url);
      return;
    }
    if (first) void Linking.getInitialURL().then(enter).catch(() => {});
    const sub = Linking.addEventListener('url', (e) => enter(e.url));
    return () => sub.remove();
  }, []);
}
