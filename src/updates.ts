/** Over-the-air updates (native): look for an update when the app opens or comes back to the front, and restart into it. */
import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Updates from 'expo-updates';
import { useStore } from './store';

const RELEASES = 'https://api.github.com/repos/chimt4chi/mujik/releases/latest';

/**
 * A newer APK in the repository's releases, or null. Release tags end in -b<build number>, which is also the APK's version code.
 * Apps built before this was added lack the native parts and always get null.
 */
async function newerApk(): Promise<{ build: number; url: string } | null> {
  if (!requireOptionalNativeModule('ExpoApplication') || !requireOptionalNativeModule('ExpoIntentLauncher')) return null;
  const Application = require('expo-application') as typeof import('expo-application');
  const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const release = await r.json();
  const build = Number(/-b(\d+)$/.exec(release.tag_name || '')?.[1] || 0);
  const url = (release.assets as any[] | undefined)?.find((a) => a.name.endsWith('.apk'))?.browser_download_url;
  return url && build > Number(Application.nativeBuildVersion || 0) ? { build, url } : null;
}

/** Downloads the APK and hands it to Android's installer, which asks the listener to confirm. */
async function install(apk: { build: number; url: string }) {
  const Files = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const Intents = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
  const file = await Files.downloadAsync(apk.url, `${Files.cacheDirectory}mujik-${apk.build}.apk`);
  if (file.status !== 200) throw new Error(`download ${file.status}`);
  const data = await Files.getContentUriAsync(file.uri);
  // flag 1 lets the installer read the file
  await Intents.startActivityAsync('android.intent.action.VIEW', { data, flags: 1, type: 'application/vnd.android.package-archive' });
}

function offer(apk: { build: number; url: string }, notify: (m: string) => void) {
  Alert.alert('Update available', 'A new version of Mujik is ready to install.', [
    { text: 'Later', style: 'cancel' },
    { text: 'Download', onPress: () => { notify('Downloading the update…'); install(apk).catch(() => notify('The update could not be downloaded. Try again from the account menu.')); } },
  ]);
}

/** Which build of the app is running, for the account menu. */
export function updateLabel(): string {
  if (!Updates.isEnabled) return 'development build';
  return Updates.updateId ? `update ${Updates.updateId.slice(0, 8)}` : 'built-in version';
}

/** Manual check from the account menu: downloads and restarts into a new update, and says what happened. */
export async function checkNow(notify: (m: string) => void): Promise<string> {
  if (__DEV__ || !Updates.isEnabled) return 'Updates only work in the installed app.';
  try {
    const apk = await newerApk();
    if (apk) { offer(apk, notify); return 'A new version is available.'; }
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
    let busy = false, offered = 0;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        // a new APK first: it is asked about once per run; failing to reach GitHub must not stop the check below
        const apk = await newerApk().catch(() => null);
        if (apk) {
          if (offered !== apk.build) { offered = apk.build; offer(apk, (m) => live.current.notify(m)); }
          busy = false;
          return;
        }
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
