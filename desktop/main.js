// Mujik for desktop (Windows, Linux): a window around the deployed web app, so the app itself is always the current version. Only this
// window, its icon and Electron come with the installer; keepCurrent() below brings new ones.
const { app, BrowserWindow, shell, Menu } = require('electron');
const { autoUpdater } = require('electron-updater');
const path = require('path');

const URL_APP = process.env.MUJIK_URL || 'https://mujik-tau.vercel.app';
const ORIGIN = new URL(URL_APP).origin;
let win = null;

// A music app needs no graphics process: without it memory use drops by roughly 100 MB. The cost is that video is decoded
// by the processor.
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('in-process-gpu');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // the next song starts by itself

function create() {
  win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 420, minHeight: 600,
    backgroundColor: '#15101E', title: 'Mujik', icon: path.join(__dirname, 'build/icon.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false },
  });
  // other sites open in the browser, never inside the app window
  const outside = (url) => { if (/^https?:/.test(url)) void shell.openExternal(url); };
  win.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (new URL(url).origin !== ORIGIN && !url.startsWith('file:')) { e.preventDefault(); outside(url); }
  });
  win.webContents.on('did-fail-load', (_e, code, _d, _u, main) => {
    if (main && code !== -3) void win.loadFile(path.join(__dirname, 'offline.html'), { query: { to: URL_APP } });
  });
  win.on('closed', () => { win = null; });
  void win.loadURL(URL_APP);
}

/** Looks for a newer installer in the "desktop" release on GitHub, downloads it quietly and puts it in place when the app is closed. */
function keepCurrent() {
  // a .deb belongs to the system's package manager, and replacing it would ask for a password
  if (!app.isPackaged || (process.platform === 'linux' && !process.env.APPIMAGE)) return;
  autoUpdater.on('error', () => {}); // offline: next time
  const look = () => { autoUpdater.checkForUpdates().catch(() => {}); };
  look();
  setInterval(look, 6 * 3600_000);
}

app.setAppUserModelId('com.chimt4chi.mujik.desktop'); // the taskbar shows the shortcut's icon and name for the window

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { Menu.setApplicationMenu(null); create(); keepCurrent(); });
  app.on('window-all-closed', () => app.quit());
}
