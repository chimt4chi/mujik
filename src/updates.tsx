/**
 * Over-the-air updates (native): looked for when the app opens or comes back to the front, and fetched without a word.
 * A silent one says nothing and runs from the next start. A normal one, which the owner wants listeners to know about, opens a window
 * with what is new and a button to restart. Which it is comes with the update (updates.json, scripts/build-ota.mjs).
 * On a television every update is silent: no window ever opens by itself there, a new APK is offered in its settings only.
 */
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Updates from 'expo-updates';
import { isAfter, newsSince } from './changelog';
import { newestRelease } from './release';
import { restart } from './restart';
import { isTV } from './tv';
import { useStore } from './store';
import { UpdateModal } from './UpdateModal';

/**
 * A newer APK in the repository's releases, or null.
 * `browser`: this app is too old to install it by itself, so the download has to go through the browser.
 */
type Apk = { build: number; version: string; mb: number; /** what changed since the installed one */ news: string[]; url: string; browser: boolean };
/** The installed APK, or null for one from before they were numbered. */
const installed = () => (requireOptionalNativeModule('ExpoApplication') ? (require('expo-application') as typeof import('expo-application')) : null);
const installedBuild = () => Number(installed()?.nativeBuildVersion || 0);
async function newerApk(): Promise<Apk | null> {
  if (Platform.OS !== 'android') return null;
  const r = await newestRelease();
  return r && r.build > installedBuild() ? { build: r.build, version: r.version, mb: r.mb, news: newsSince(r.notes, installed()?.nativeApplicationVersion || ''), url: r.url, browser: !requireOptionalNativeModule('ExpoIntentLauncher') } : null;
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
  try { await install(apk, step); } catch { await Linking.openURL(apk.url).catch(() => notify('The update could not be downloaded. Check for updates again to retry.')); }
  loading = null;
  if (shown?.apk.build === apk.build) show(null);
}

/* ---------- An update that has arrived over the air ---------- */
const running = require('../version.json').version as string;
type Arrived = { id: string; version: string; news: string[]; restarts: boolean };
let arrived: Arrived | null = null;
const tell = (a: Arrived | null) => { arrived = a; watching.forEach((f) => f()); };
/** What listeners are told about this update, or null when it is a silent one. */
function announced(manifest: unknown): Arrived | null {
  if (isTV) return null;
  const m = manifest as { id?: string; extra?: { mujik?: { version?: string; announce?: string; changes?: string } } } | undefined, about = m?.extra?.mujik;
  // also when the update they missed was a normal one and only the newest is silent
  if (!about?.version || !about.announce || !isAfter(about.announce, running)) return null;
  return { id: m?.id ?? about.version, version: about.version, news: newsSince(about.changes ?? '', running), restarts: false };
}
async function restartNow(notify: (m: string) => void) {
  if (arrived) tell({ ...arrived, restarts: true });
  try { await restart(() => Updates.reloadAsync()); } catch { tell(null); notify('The update starts by itself the next time you open Mujik.'); }
}

/** Which build of the app is running, for the settings. */
export function updateLabel(): string {
  if (!Updates.isEnabled) return 'development build';
  const app = Platform.OS !== 'android' ? '' : installedBuild() ? `build ${installedBuild()} · ` : 'old build · ';
  return app + (Updates.updateId ? `update ${Updates.updateId.slice(0, 8)}` : 'built-in version');
}

/** Manual check from the settings: downloads a new update and says what happened. It never restarts the app by itself. */
export async function checkNow(): Promise<string> {
  if (__DEV__ || !Updates.isEnabled) return 'Updates only work in the installed app.';
  try {
    let sure = true; // a new APK that nobody could tell about must not stop the check below
    const apk = await newerApk().catch(() => { sure = false; return null; });
    if (apk) { offer(apk); return ''; } // the window says it
    const r = await Updates.checkForUpdateAsync();
    if (!r.isAvailable) return sure ? 'You are on the latest version.' : 'Could not find out if there is a new app. Try again in a while.';
    await Updates.fetchUpdateAsync();
    const news = announced(r.manifest);
    if (news) { tell(news); return ''; } // the window says it
    return 'The newest version is ready. It starts by itself the next time you open Mujik.';
  } catch {
    return 'Could not check for updates. Try again when you are online.';
  }
}

/** So long away from the app that a fresh start is no surprise. */
const AWAY_MS = 15 * 60_000;

/**
 * An update that has arrived runs from the app's next start, a silent one also when the listener comes back after a while and nothing is playing.
 * The app never restarts under anyone's fingers, and the song stays where it was. Only a normal update and a new APK are asked about.
 */
export function AutoUpdate() {
  const { playing, notify } = useStore('playing', 'notify');
  const live = useRef(playing);
  useEffect(() => { live.current = playing; });
  const asked = useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, () => shown);
  const news = useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, () => arrived);
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let busy = false, offered = 0, told = '', ready = false, left = 0;
    const check = async () => {
      if (busy) return;
      busy = true;
      try {
        // a new APK first: it is asked about once per run; failing to reach GitHub must not stop the check below
        const apk = isTV ? null : await newerApk().catch(() => null);
        if (apk) {
          if (offered !== apk.build) { offered = apk.build; offer(apk); }
          busy = false;
          return;
        }
        const r = await Updates.checkForUpdateAsync();
        if (r.isAvailable) {
          await Updates.fetchUpdateAsync();
          const news = announced(r.manifest);
          ready = !news; // a normal one only restarts when the listener says so
          if (news && told !== news.id) { told = news.id; tell(news); } // once per run
        }
      } catch { /* offline or no update: try again next time */ }
      busy = false;
    };
    void check();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') left = Date.now();
      if (st !== 'active') return;
      const away = left ? Date.now() - left : 0;
      left = 0;
      if (ready && away >= AWAY_MS && !live.current) restart(() => Updates.reloadAsync()).catch(() => {});
      else void check();
    });
    return () => sub.remove();
  }, []);
  if (!asked && news) return <UpdateModal restarts={news.restarts} version={news.version} mb={0} news={news.news} progress={null} onLater={() => { if (!news.restarts) tell(null); }} onUpdate={() => { void restartNow(notify); }} />;
  return asked && <UpdateModal version={asked.apk.version} mb={asked.apk.mb} news={asked.apk.news} progress={asked.progress} onLater={() => show(null)} onUpdate={() => { void update(asked.apk, notify); }} />;
}
