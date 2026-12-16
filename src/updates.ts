/** Over-the-air updates (native): look for an update when the app opens or comes back to the front, and restart into it. */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';
import { useStore } from './store';

/** Which build of the app is running, for the account menu. */
export function updateLabel(): string {
  if (!Updates.isEnabled) return 'development build';
  return Updates.updateId ? `update ${Updates.updateId.slice(0, 8)}` : 'built-in version';
}

/** Manual check from the account menu: downloads and restarts into a new update, and says what happened. */
export async function checkNow(): Promise<string> {
  if (__DEV__ || !Updates.isEnabled) return 'Updates only work in the installed app.';
  try {
    const r = await Updates.checkForUpdateAsync();
    if (!r.isAvailable) return 'You are on the latest version.';
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
    return 'Updated.';
  } catch {
    return 'Could not check for updates. Try again when you are online.';
  }
}

export function AutoUpdate() {
  const { playing, notify } = useStore();
  const live = useRef({ playing, notify });
  live.current = { playing, notify };
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        const r = await Updates.checkForUpdateAsync();
        if (r.isAvailable) {
          live.current.notify('Downloading an update…');
          await Updates.fetchUpdateAsync();
          if (live.current.playing) live.current.notify('Update ready: it starts the next time you open Mujik.');
          else await Updates.reloadAsync();
        }
      } catch { /* offline or no update: try again next time */ }
      busy = false;
    };
    void check();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void check(); });
    return () => sub.remove();
  }, []);
  return null;
}
