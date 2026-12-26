/** The installable apps: where the newest files are, who downloaded which, and what the developer sees of that. */
import { env, getDb } from "../db/index.ts";

const DAY = 86_400_000, KEEP = 10 * 60_000;
const REPO = () => env("OTA_REPO") || "chimt4chi/mujik";
const UA = { "User-Agent": "MusicApp" };

/** What can be downloaded, and how its file is called. The computer and iPhone files have an address that never changes. */
const FILES = {
  android: { name: /\.apk$/i, at: "" },
  windows: { name: /^Mujik-Setup\.exe$/, at: "desktop/Mujik-Setup.exe" },
  deb: { name: /\.deb$/i, at: "desktop/Mujik.deb" },
  linux: { name: /\.AppImage$/i, at: "desktop/Mujik.AppImage" },
  iphone: { name: /\.ipa$/i, at: "ios/Mujik-iPhone-unsigned.ipa" },
} as const;
type FileId = keyof typeof FILES;
/** The same file can be meant for a phone or for a TV. */
const APPS = new Set<string>([...Object.keys(FILES), "tv"]);

export type AppFile = { url: string; /** "" when not known */ version: string; /** 0 when not known */ mb: number };
type Asset = { name: string; url: string; mb: number };

const get = (url: string, init: RequestInit = {}) => fetch(url, { headers: UA, signal: AbortSignal.timeout(6000), ...init });

/** The newest release. GitHub answers only 60 of these an hour to one address, and this server shares its address with others: then the
 * page that people see is read instead. */
async function newest(): Promise<{ tag: string; assets: Asset[] }> {
  const site = `https://github.com/${REPO()}/releases`;
  try {
    const r = await get(`https://api.github.com/repos/${REPO()}/releases/latest`);
    if (!r.ok) throw new Error(`GitHub ${r.status}`);
    const d = await r.json();
    return { tag: String(d.tag_name), assets: d.assets.map((a: any) => ({ name: a.name, url: a.browser_download_url, mb: Math.round(a.size / 1048576) })) };
  } catch {
    const to = (await get(`${site}/latest`, { redirect: "manual" })).headers.get("location") ?? "";
    const tag = /\/tag\/([\w.-]+)$/.exec(to)?.[1];
    if (!tag) throw new Error("No release found");
    const html = await (await get(`${site}/expanded_assets/${tag}`)).text();
    const assets = [...html.matchAll(/href="(\/[\w./-]+\/releases\/download\/[\w.-]+\/([\w.-]+))"([\s\S]*?)(?=href="|$)/g)]
      .map((m) => ({ name: m[2], url: `https://github.com${m[1]}`, mb: Math.round(Number(/>\s*([\d.]+) MB\s*</.exec(m[3])?.[1] ?? 0)) }));
    return { tag, assets };
  }
}
/** The version of the computer apps, which have their own releases. */
async function desktopVersion(): Promise<string> {
  const r = await get(`https://github.com/${REPO()}/releases/download/desktop/latest.yml`);
  return r.ok ? /^version:\s*([\d.]+)/m.exec(await r.text())?.[1] ?? "" : "";
}

let kept: { at: number; files: Partial<Record<FileId, AppFile>> } | null = null;
/** The newest file for every system. Android's is missing when GitHub cannot be asked. */
export async function appFiles(): Promise<Partial<Record<FileId, AppFile>>> {
  if (kept && Date.now() - kept.at < KEEP) return kept.files;
  const [release, desktop] = await Promise.all([newest().catch(() => null), desktopVersion().catch(() => "")]);
  if (!release && kept) return kept.files; // rather old than none
  const files: Partial<Record<FileId, AppFile>> = {};
  for (const id of Object.keys(FILES) as FileId[]) {
    const { name, at } = FILES[id], a = release?.assets.find((x) => name.test(x.name));
    const url = at ? `https://github.com/${REPO()}/releases/download/${at}` : a?.url;
    if (url) files[id] = { url, mb: a?.mb ?? 0, version: id === "iphone" ? "" : id === "android" ? /^v([\d.]+)-b/.exec(release!.tag)?.[1] ?? "" : desktop };
  }
  if (files.android) kept = { at: Date.now(), files };
  return files;
}

/** Notes that a listener downloaded an app. False: not something that can be downloaded, or too many today. */
export async function addDownload(userId: string, b: Record<string, unknown>): Promise<boolean> {
  const app = String(b.app ?? ""), version = /^\d+(\.\d+){1,3}$/.exec(String(b.version ?? ""))?.[0] ?? "";
  if (!APPS.has(app)) return false;
  const device = typeof b.device === "string" ? b.device.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 160) : "";
  const now = Date.now();
  const rows = await (await getDb()).run(
    `INSERT INTO app_downloads (user_id, app, version, device, created_at)
     SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM app_downloads WHERE user_id = ? AND created_at > ?) < 30 RETURNING id`,
    [userId, app, version.slice(0, 20), device, now, userId, now - DAY],
  );
  return rows.length > 0;
}

/** For the developer: how often each app was downloaded, and by which accounts (the newest first). */
export async function listDownloads() {
  const [apps, accounts, users] = await (await getDb()).batch([
    ["SELECT app, COUNT(*) AS times, COUNT(DISTINCT user_id) AS accounts, MAX(created_at) AS last FROM app_downloads GROUP BY app ORDER BY times DESC"],
    // SQLite takes the other columns from the row that MAX() found, so version and device are those of the last download
    [`SELECT COALESCE(u.email, u.phone) AS account, d.app, COUNT(*) AS times, MAX(d.created_at) AS last, d.version, d.device
      FROM app_downloads d JOIN users u ON u.id = d.user_id GROUP BY d.user_id, d.app ORDER BY last DESC LIMIT 1000`],
    ["SELECT COUNT(*) AS n, (SELECT COUNT(DISTINCT user_id) FROM app_downloads) AS downloaders FROM users"],
  ]);
  return { apps, accounts, users: Number(users[0].n), downloaders: Number(users[0].downloaders) };
}
