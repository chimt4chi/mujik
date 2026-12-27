// Builds an over-the-air update for the Android and iPhone apps and writes it where the OTA workflow publishes it:
//   ota-out/<runtimeVersion>/manifest.json       the update for Android, in the Expo Updates manifest format (served by /api/ota/manifest)
//   ota-out/<runtimeVersion>/ios/manifest.json   the same for iPhones
//   ota-out/<runtimeVersion>/...                 the JavaScript bundles and assets they point to
// Needs EXPO_PUBLIC_VEROME_API_URL (baked into the bundle) and OTA_RAW_BASE (public address of the "ota" branch).
//   OTA_RAW_BASE=https://raw.githubusercontent.com/<owner>/<repo>/ota
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.env.OTA_RAW_BASE || '').replace(/\/+$/, '');
if (!/^https?:\/\//.test(base)) throw new Error('OTA_RAW_BASE must be set, e.g. https://raw.githubusercontent.com/<owner>/<repo>/ota');
if (!process.env.EXPO_PUBLIC_VEROME_API_URL) throw new Error('EXPO_PUBLIC_VEROME_API_URL must be set (the deployed site address)');

const runtimeVersion = JSON.parse(readFileSync('app.json', 'utf8')).expo.runtimeVersion;
const ROOT = 'ota-out';
const out = join(ROOT, runtimeVersion);
const tmp = join(ROOT, '.export');
rmSync(ROOT, { recursive: true, force: true });
mkdirSync(ROOT, { recursive: true });

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32', maxBuffer: 50 * 1024 * 1024 });
run('npx', ['expo', 'export', '--platform', 'android', '--platform', 'ios', '--output-dir', tmp]);
const expoConfig = JSON.parse(run('npx', ['expo', 'config', '--type', 'public', '--json']));

// For src/updates.tsx: `announce` is the newest version that listeners are told about; those after it are silent. With what is new in
// the latest 15 versions, for the window that tells them.
const mujik = {
  version: JSON.parse(readFileSync('version.json', 'utf8')).version,
  announce: JSON.parse(readFileSync('updates.json', 'utf8')).announce,
  changes: readFileSync('CHANGELOG.md', 'utf8').split(/^(?=## )/m).slice(1, 16).join(''),
};
if (!/^\d+\.\d+\.\d+$/.test(mujik.announce)) throw new Error('updates.json: "announce" must be a version number');

const files = JSON.parse(readFileSync(join(tmp, 'metadata.json'), 'utf8')).fileMetadata;

const b64url = (buf) => createHash('sha256').update(buf).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const md5 = (buf) => createHash('md5').update(buf).digest('hex');
const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ttf: 'font/ttf', otf: 'font/otf', json: 'application/json', mp3: 'audio/mpeg', mp4: 'video/mp4', svg: 'image/svg+xml' };
const url = (path) => `${base}/${runtimeVersion}/${path.replace(/\\/g, '/')}`;

const asset = (path, ext) => {
  const bytes = readFileSync(join(tmp, path));
  return { hash: b64url(bytes), key: md5(bytes), fileExtension: ext ? `.${ext}` : undefined, contentType: ext ? TYPES[ext] || 'application/octet-stream' : 'application/javascript', url: url(path) };
};
function manifestFor(platform) {
  const meta = files?.[platform];
  if (!meta?.bundle) throw new Error(`The export has no ${platform} bundle`);
  const hex = createHash('sha256').update(readFileSync(join(tmp, meta.bundle))).digest('hex');
  return {
    // The update id is a UUID made from the bundle's hash: same code, same id.
    id: `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`,
    createdAt: new Date().toISOString(),
    runtimeVersion,
    launchAsset: asset(meta.bundle, null),
    assets: (meta.assets || []).map((a) => asset(a.path, a.ext)),
    metadata: {},
    extra: { expoClient: expoConfig, mujik },
  };
}
const manifests = { android: manifestFor('android'), ios: manifestFor('ios') };

mkdirSync(join(out, 'ios'), { recursive: true });
cpSync(tmp, out, { recursive: true });
rmSync(join(out, 'metadata.json'), { force: true });
rmSync(tmp, { recursive: true, force: true });
for (const [platform, manifest] of Object.entries(manifests)) {
  writeFileSync(join(out, platform === 'ios' ? 'ios' : '', 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`OTA update ${manifest.id} (${platform}) for runtime ${runtimeVersion}: ${1 + manifest.assets.length} files -> ${out}`);
  if (!existsSync(join(out, files[platform].bundle))) throw new Error(`The ${platform} bundle is missing from the output`);
}
