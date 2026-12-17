// Mujik for desktop: a window around the deployed web app, so it is always the current version and needs no updates of its own.
const { app, BrowserWindow, shell, Menu } = require('electron');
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

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { Menu.setApplicationMenu(null); create(); });
  app.on('window-all-closed', () => app.quit());
}
