/** Over-the-air updates (native): looked for when the app opens or comes back to the front, and fetched without a word. */
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Updates from 'expo-updates';
import { newsSince } from './changelog';
import { useStore } from './store';
import { UpdateModal } from './UpdateModal';

const RELEASES = 'https://api.github.com/repos/chimt4chi/mujik/releases/latest';

/**
 * A newer APK in the repository's releases, or null. Release tags end in -b<build number>, which is also the APK's version code.
 * `browser`: this app is too old to install it by itself, so the download has to go through the browser.
 */
type Apk = { build: number; version: string; mb: number; /** what changed since the installed one */ news: string[]; url: string; browser: boolean };
/** The installed APK, or null for one from before they were numbered. */
const installed = () => (requireOptionalNativeModule('ExpoApplication') ? (require('expo-application') as typeof import('expo-application')) : null);
const installedBuild = () => Number(installed()?.nativeBuildVersion || 0);
async function newerApk(): Promise<Apk | null> {
  if (Platform.OS !== 'android') return null;
  const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const release = await r.json();
  const build = Number(/-b(\d+)$/.exec(release.tag_name || '')?.[1] || 0);
  const file = (release.assets as any[] | undefined)?.find((a) => a.name.endsWith('.apk'));
  return file && build > installedBuild() ? { build, version: /^v([\d.]+)-b/.exec(release.tag_name)?.[1] ?? '', mb: Math.round((file.size || 0) / 1048576), news: newsSince(release.body || '', installed()?.nativeApplicationVersion || ''), url: file.browser_download_url, browser: !requireOptionalNativeModule('ExpoIntentLauncher') } : null;
}

/** Downloads the APK and hands it to Android's installer, which asks the listener to confirm. */
async function install(apk: Apk, progress: (p: number) => void) {
  if (apk.browser) { await Linking.openURL(apk.url); return; }
  const Files = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const Intents = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
  const file = await Files.createDownloadResumable(apk.url, `${Files.cacheDirectory}mujik-${apk.build}.apk`, {}, (p) => {
    if (p.totalBytesExpectedToWrite > 0) progress(p.totalBytesWritten / p.totalBytesExpectedToWrite);
  }).downloadAsync();
  if (file?.status !== 200) throw new Error(`download ${file?.status}`);
  progress(1);
  const data = await Files.getContentUriAsync(file.uri);
  // flag 1 lets the installer read the file
  await Intents.startActivityAsync('android.intent.action.VIEW', { data, flags: 1, type: 'application/vnd.android.package-archive' });
}

/* ---------- The window that asks about a new APK (drawn by AutoUpdate) ---------- */
type Offer = { apk: Apk; /** 0 to 1 while it is downloaded */ progress: number | null };
let shown: Offer | null = null, loading: Offer | null = null; // a download goes on after its window was hidden
const watching = new Set<() => void>();
const show = (o: Offer | null) => { shown = o; watching.forEach((f) => f()); };
const offer = (apk: Apk) => show(loading?.apk.build === apk.build ? loading : { apk, progress: null });
async function update(apk: Apk, notify: (m: string) => void) {
  const step = (progress: number) => {
    if (loading && progress < 1 && progress - (loading.progress ?? 0) < 0.01) return;
    loading = { apk, progress };
    if (shown?.apk.build === apk.build) show(loading);
  };
  if (apk.browser) show(null); else step(0);
  try { await install(apk, step); } catch { await Linking.openURL(apk.url).catch(() => notify('The update could not be downloaded. Try again from the account menu.')); }
  loading = null;
  if (shown?.apk.build === apk.build) show(null);
}

/** Which build of the app is running, for the account menu. */
export function updateLabel(): string {
  if (!Updates.isEnabled) return 'development build';
  const app = Platform.OS !== 'android' ? '' : installedBuild() ? `build ${installedBuild()} · ` : 'old build · ';
  return app + (Updates.updateId ? `update ${Updates.updateId.slice(0, 8)}` : 'built-in version');
}

/** Manual check from the account menu: downloads and restarts into a new update, and says what happened. */
export async function checkNow(): Promise<string> {
  if (__DEV__ || !Updates.isEnabled) return 'Updates only work in the installed app.';
  try {
    const apk = await newerApk();
    if (apk) { offer(apk); return ''; } // the window says it
    const r = await Updates.checkForUpdateAsync();
    if (!r.isAvailable) return 'You are on the latest version.';
    await Updates.fetchUpdateAsync();
    await Updates.reloadAsync();
    return 'Updated.';
  } catch {
    return 'Could not check for updates. Try again when you are online.';
  }
}

/** So long away from the app that a fresh start is no surprise. */
const AWAY_MS = 15 * 60_000;

/**
 * An update that has arrived runs from the app's next start, or when the listener comes back after a while and nothing is playing.
 * Nobody is told, and the app never restarts under anyone's fingers. Only a new APK is asked about, since Android has to be.
 */
export function AutoUpdate() {
  const { playing, notify } = useStore('playing', 'notify');
  const live = useRef(playing);
  useEffect(() => { live.current = playing; });
  const asked = useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, () => shown);
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let busy = false, offered = 0, ready = false, left = 0;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        // a new APK first: it is asked about once per run; failing to reach GitHub must not stop the check below
        const apk = await newerApk().catch(() => null);
        if (apk) {
          if (offered !== apk.build) { offered = apk.build; offer(apk); }
          busy = false;
          return;
        }
        const r = await Updates.checkForUpdateAsync();
        if (r.isAvailable) { await Updates.fetchUpdateAsync(); ready = true; }
      } catch { /* offline or no update: try again next time */ }
      busy = false;
    };
    void check();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') left = Date.now();
      if (st !== 'active') return;
      const away = left ? Date.now() - left : 0;
      left = 0;
      if (ready && away >= AWAY_MS && !live.current) Updates.reloadAsync().catch(() => {});
      else void check();
    });
    return () => sub.remove();
  }, []);
  return asked && <UpdateModal version={asked.apk.version} mb={asked.apk.mb} news={asked.apk.news} progress={asked.progress} onLater={() => show(null)} onUpdate={() => { void update(asked.apk, notify); }} />;
}
