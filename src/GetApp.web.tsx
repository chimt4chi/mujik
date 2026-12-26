/**
 * The website's "Get the app" window: the right file for the device it is opened on, the other systems next to it, and how to install
 * each. It has an address of its own to pass on, /get. Which account downloaded what is noted on the server (scripts/downloads.mjs).
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { track } from './analytics';
import { authFetch, useAuth, userLabel } from './auth';
import { pushBack } from './back';
import { platformText } from './bugs';
import { API_BASE } from './config';
import { Icon } from './icon';
import { Enter, Press } from './motion';
import { AppMark, C, F, IconBtn, IconName, Pill } from './ui';

const ADDRESS = 'mujik-tau.vercel.app/get';
/** https:// and the address above as a QR code, one number for each row. */
const QR = [0x1fcc57f, 0x104cd41, 0x174e35d, 0x175b85d, 0x175b55d, 0x1045d41, 0x1fd557f, 0x5000, 0x18e4e18, 0xf126be, 0x194d6eb, 0x15a15f9, 0x127e261, 0x1212722, 0x17ecb3b, 0x149542d, 0x146ddf4, 0x12110, 0x1fdf551, 0x105a511, 0x174bff5, 0x174b6c0, 0x174570d, 0x1058531, 0x1fd9149];
const RELEASES = 'https://github.com/chimt4chi/mujik/releases';

type System = 'android' | 'iphone' | 'windows' | 'linux' | 'tv' | 'mac';
type FileId = 'android' | 'windows' | 'deb' | 'linux' | 'iphone';
type Files = Partial<Record<FileId, { url: string; version: string; mb: number }>>;
/** `app` is what is noted: a TV gets the same file as a phone. */
type Choice = { app: FileId | 'tv'; file: FileId; label: string };
type Way = { label: string; icon: IconName; title: string; needs: string; steps: string[]; choices: Choice[]; /** under the steps, before a choice that few people need */ other?: string };

const WAYS: Record<System, Way> = {
  android: {
    label: 'Android', icon: 'logo-android', title: 'Mujik for Android', needs: 'Android 7 or newer',
    choices: [{ app: 'android', file: 'android', label: 'Download for Android' }],
    steps: ['Download the file, then open it.', 'If Android asks, allow your browser to install apps.', 'Open Mujik and sign in with the same account. Your songs are waiting there.'],
  },
  iphone: {
    label: 'iPhone', icon: 'logo-apple', title: 'Mujik for iPhone and iPad', needs: 'Goes on your home screen and opens like an app',
    steps: ['Open this page in Safari.', 'Tap Share. On newer iPhones it is behind the three dots.', 'Choose “Add to Home Screen”.'],
    other: 'There is an app file too. Apple only lets you install it with a tool such as AltStore or Sideloadly, and it has to be renewed every 7 days.',
    choices: [{ app: 'iphone', file: 'iphone', label: 'Download the app file' }],
  },
  windows: {
    label: 'Windows', icon: 'logo-windows', title: 'Mujik for Windows', needs: 'Windows 10 or newer',
    choices: [{ app: 'windows', file: 'windows', label: 'Download for Windows' }],
    steps: ['Open Mujik-Setup.exe once it is downloaded.', 'Windows may say it doesn’t know the app, because it isn’t signed. Choose “More info”, then “Run anyway”.', 'Mujik opens by itself. From then on it keeps itself up to date.'],
  },
  linux: {
    label: 'Linux', icon: 'logo-tux', title: 'Mujik for Linux', needs: 'For 64-bit computers',
    choices: [{ app: 'deb', file: 'deb', label: 'Ubuntu, Debian, Mint' }, { app: 'linux', file: 'linux', label: 'Any other Linux' }],
    steps: ['Ubuntu, Debian or Mint: open Mujik.deb and choose Install.', 'Any other: allow Mujik.AppImage to run as a program in its properties, then open it.', 'The AppImage keeps itself up to date. For a newer .deb, come back here.'],
  },
  tv: {
    label: 'TV', icon: 'tv-outline', title: 'Mujik for your TV', needs: 'Android TV or Google TV',
    choices: [{ app: 'tv', file: 'android', label: 'Download for TV' }],
    steps: ['Download the file here and copy it to a USB stick.', 'Plug the stick into the TV and open the file there with a file manager app.', 'If the TV asks, allow that app to install apps.'],
  },
  mac: {
    label: 'Mac', icon: 'laptop-outline', title: 'Mujik on a Mac', needs: 'No separate app yet, but the website works like one',
    choices: [],
    steps: ['In Safari, open the File menu and choose “Add to Dock”.', 'In Chrome, open the three dots, then “Cast, save and share”, then “Install page as app”.'],
  },
};

const browser = typeof navigator !== 'undefined' && typeof window !== 'undefined'; // not while the site is being built
const agent = browser ? navigator.userAgent : '';
const inDesktopApp = /\bElectron\//.test(agent);
const installed = inDesktopApp || (browser && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true));
const here: System = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1) ? 'iphone' // an iPad calls itself a Mac
  : /Android|CrOS/.test(agent) ? 'android' : /Windows/.test(agent) ? 'windows' : /Macintosh/.test(agent) ? 'mac' : /Linux|X11/.test(agent) ? 'linux' : 'android';
const onPhone = here === 'iphone' || /Android/.test(agent);
const device = !onPhone ? 'computer' : Math.min(screen.width, screen.height) >= 600 ? 'tablet' : 'phone';

let asked = browser && /^\/get\/?$/.test(location.pathname);
/** Did somebody come for the app, by its address? */
export const askedForApp = () => asked;

let list: Promise<Files> | null = null;
const loadFiles = () => (list ??= fetch(`${API_BASE}/api/app`).then((r) => { if (!r.ok) throw new Error(`app ${r.status}`); return r.json() as Promise<Files>; }).catch((): Files => { list = null; return {}; }));

/** Tells the server who downloaded what. The download itself never waits for it. */
async function note(app: Choice['app'], version: string) {
  const body = JSON.stringify({ app, version, device: platformText() });
  const send = () => authFetch('/api/me/downloads', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body }).then((r) => r.status < 500, () => false);
  if (!(await send())) setTimeout(() => { void send(); }, 5000);
}
function open(url: string, tab?: boolean) {
  const a = document.createElement('a');
  a.href = url; a.rel = 'noopener';
  if (tab) a.target = '_blank';
  document.body.appendChild(a); a.click(); a.remove();
}

function DownloadButton({ choice, files, quiet }: { choice: Choice; /** null: still being looked up */ files: Files | null; quiet?: boolean }) {
  const [started, setStarted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const file = files?.[choice.file];
  const go = async () => {
    if (started) return;
    setStarted(true);
    timer.current = setTimeout(() => setStarted(false), 5000);
    const f = file ?? (await loadFiles())[choice.file];
    open(f?.url ?? RELEASES, !f); // without the address of the file, the page that lists them
    if (!f) return;
    void note(choice.app, f.version);
    track('get_app', { app: choice.app, version: f.version });
  };
  const ink = quiet ? C.text : '#1A0F14';
  const facts = [file?.version, file?.mb ? `${file.mb} MB` : ''].filter(Boolean).join(' · ');
  return (
    <Press accessibilityRole="button" accessibilityLabel={choice.label} onPress={() => { void go(); }}
      style={({ hovered }) => ({ flexGrow: 1, flexBasis: 220, maxWidth: 340, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 9, borderRadius: 22, backgroundColor: quiet ? (hovered ? '#3A2E57' : C.cardHover) : hovered ? '#FF8073' : C.green })}>
      <Icon name={started ? 'checkmark' : 'download-outline'} size={22} color={ink} />
      <View style={{ flexShrink: 1 }}>
        <Text style={{ color: ink, fontSize: 16, fontWeight: '800' }}>{started ? 'Download started' : choice.label}</Text>
        {!!facts && <Text style={{ color: ink, opacity: 0.75, fontSize: 12.5, fontWeight: '600', marginTop: 1 }}>{facts}</Text>}
      </View>
    </Press>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <View style={{ gap: 12 }}>
      {steps.map((s, i) => (
        <View key={s} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,181,71,0.14)' }}>
            <Text style={{ color: C.amber, fontSize: 13, fontWeight: '800' }}>{i + 1}</Text>
          </View>
          <Text style={{ flex: 1, color: C.text, fontSize: 15, lineHeight: 22, paddingTop: 1 }}>{s}</Text>
        </View>
      ))}
    </View>
  );
}

/** For the phone in one's hand while sitting at the computer. */
function Scan() {
  const n = QR.length;
  const dots = QR.flatMap((row, y) => Array.from({ length: n }, (_, x) => ((row >> (n - 1 - x)) & 1 ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <View style={{ width: 168, alignItems: 'center', gap: 10 }}>
      <svg role="img" aria-label={`QR code for ${ADDRESS}`} viewBox="-3 -3 31 31" width={148} height={148} shapeRendering="crispEdges" style={{ borderRadius: 18, background: '#fff' }}><path d={dots} fill="#15101E" /></svg>
      <Text style={{ color: C.dim, fontSize: 13, lineHeight: 18, textAlign: 'center' }}>Scan this with your phone to open this page there.</Text>
    </View>
  );
}

export function GetApp({ onClose }: { onClose: () => void }) {
  const { width } = useWindowDimensions(), roomy = width >= 680;
  const { auth } = useAuth();
  const [pick, setPick] = useState<System>(inDesktopApp ? 'android' : here);
  const [files, setFiles] = useState<Files | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    let live = true;
    void loadFiles().then((f) => { if (live) setFiles(f); });
    if (asked) { asked = false; history.replaceState(history.state, '', '/'); } // a refresh doesn't ask again
    const drop = pushBack(() => close.current());
    return () => { live = false; drop(); };
  }, []);
  const way = WAYS[pick], mine = pick === here && !inDesktopApp;
  const scan = !onPhone && roomy && (pick === 'android' || pick === 'iphone');
  const elsewhere = onPhone && (pick === 'windows' || pick === 'linux' || pick === 'mac');
  const buttons = way.choices.length > 0 && (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {way.choices.map((c, i) => <DownloadButton key={c.app} choice={c} files={files} quiet={!!way.other || i > 0} />)}
    </View>
  );
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(8,5,14,0.66)', alignItems: 'center', justifyContent: 'center', padding: roomy ? 24 : 12, cursor: 'auto' } as object}>
        {/* the same size for every system, so that the buttons to choose one stay where they are */}
        <Enter y={24} scale={0.96} ms={320} style={{ width: '100%', maxWidth: 700, maxHeight: '100%', height: roomy ? undefined : '100%' }}>
          <Pressable onPress={() => {}} style={{ flexShrink: 1, flexGrow: roomy ? 0 : 1, backgroundColor: C.panel, borderRadius: 28, borderWidth: 1, borderColor: 'rgba(247,241,255,0.1)', overflow: 'hidden', cursor: 'auto' } as object}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: roomy ? 26 : 18, paddingRight: 12, paddingTop: 18, paddingBottom: 14 }}>
              <AppMark size={46} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text accessibilityRole="header" style={{ color: C.text, fontSize: roomy ? 28 : 24, fontFamily: F.display, letterSpacing: -0.7 }}>Get the app</Text>
                <Text style={{ color: C.dim, fontSize: 14, marginTop: 1 }}>Free, with all your songs in it.</Text>
              </View>
              <IconBtn name="close" label="Close" size={24} color={C.text} onPress={onClose} style={{ alignSelf: 'flex-start' }} />
            </View>
            <ScrollView contentContainerStyle={{ paddingHorizontal: roomy ? 26 : 18, paddingBottom: 22, gap: 16 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {(Object.keys(WAYS) as System[]).map((s) => <Pill key={s} label={WAYS[s].label} active={s === pick} onPress={() => setPick(s)} />)}
              </View>
              <Enter key={pick} y={10} ms={260} style={{ backgroundColor: C.bg, borderRadius: 24, padding: roomy ? 24 : 18, minHeight: roomy ? 400 : undefined, flexDirection: 'row', gap: 28 }}>
                <View style={{ flex: 1, minWidth: 0, gap: 18 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <View style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.cardHover }}><Icon name={way.icon} size={24} color={C.amber} /></View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      {mine && <Text style={{ color: C.amber, fontSize: 13, fontWeight: '800' }}>For this {device}</Text>}
                      <Text style={{ color: C.text, fontSize: 20, fontFamily: F.displayB, letterSpacing: -0.3 }}>{way.title}</Text>
                      <Text style={{ color: C.dim, fontSize: 13.5, lineHeight: 19 }}>{way.needs}</Text>
                    </View>
                  </View>
                  {elsewhere && <Text style={{ color: C.text, fontSize: 15, lineHeight: 22 }}>Open <Text selectable style={{ color: C.amber, fontWeight: '700' }}>{ADDRESS}</Text> on your computer.</Text>}
                  {!way.other && !elsewhere && buttons}
                  <Steps steps={way.steps} />
                  {!!way.other && (
                    <View style={{ gap: 14, paddingTop: 18, borderTopWidth: 1, borderTopColor: 'rgba(247,241,255,0.08)' }}>
                      <Text style={{ color: C.dim, fontSize: 13.5, lineHeight: 20 }}>{way.other}</Text>
                      {buttons}
                    </View>
                  )}
                </View>
                {scan && <Scan />}
              </Enter>
              <Text style={{ color: C.dim, fontSize: 13, lineHeight: 19 }}>Downloads are noted with your account{auth ? ` (${userLabel(auth.user)})` : ''}.</Text>
            </ScrollView>
          </Pressable>
        </Enter>
      </Pressable>
    </Modal>
  );
}

/** Where everybody sees it, except in the app itself. */
export function GetAppPill({ onPress }: { onPress: () => void }) {
  if (installed) return null;
  return (
    <Press accessibilityRole="button" accessibilityLabel="Get the app" onPress={onPress}
      style={({ hovered }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, backgroundColor: hovered ? 'rgba(255,181,71,0.24)' : 'rgba(255,181,71,0.14)' })}>
      <Icon name="cloud-download-outline" size={17} color={C.amber} />
      <Text style={{ color: C.amber, fontSize: 14, fontWeight: '800' }}>Get the app</Text>
    </Press>
  );
}
