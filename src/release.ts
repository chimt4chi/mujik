/**
 * The newest Android app that can be downloaded. GitHub answers only 60 such questions an hour to one internet connection, and phones
 * often share theirs with strangers: then Mujik's own server is asked, which knows the file but not what is new in it.
 * Throws when neither answers. Release tags end in -b<build number>, which is also the APK's version code.
 */
import { API_BASE } from './config';

const RELEASES = 'https://api.github.com/repos/chimt4chi/mujik/releases/latest';
export type Release = { build: number; version: string; mb: number; /** the release's text, or '' */ notes: string; url: string };

const read = (tag: string) => { const m = /^v([\d.]+)-b(\d+)$/.exec(tag); return { version: m?.[1] ?? '', build: Number(m?.[2] ?? 0) }; };

export async function newestRelease(): Promise<Release | null> {
  try {
    const r = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error(`GitHub ${r.status}`);
    const d = await r.json(), file = (d.assets as any[] | undefined)?.find((a) => a.name.endsWith('.apk'));
    return file ? { ...read(d.tag_name || ''), mb: Math.round((file.size || 0) / 1048576), notes: d.body || '', url: file.browser_download_url } : null;
  } catch {
    const r = await fetch(`${API_BASE}/api/app`), file = r.ok ? (await r.json()).android : null;
    const tag = /^https:\/\/github\.com\/chimt4chi\/mujik\/releases\/download\/([^/]+)\/[^/]+\.apk$/.exec(file?.url ?? '')?.[1];
    if (!tag) throw new Error('No answer about the newest app');
    return { ...read(tag), mb: file.mb || 0, notes: '', url: file.url };
  }
}
