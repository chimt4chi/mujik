/** What the owner can change from the dashboard, for everybody at once. Anything never changed has the value written here. */
import { env, getDb } from "../db/index.ts";

export type Settings = {
  /** the shared password as a hash, once it was changed; "" is the original one */
  password: string; passwordAt: number;
  /** may somebody new sign in */
  signups: boolean;
  /** the line under the sign-in form; "" writes itself */
  note: string;
  /** how long a sign-in lasts */
  days: number;
  voice: boolean; voiceEach: number; humEach: number;
  /** translations of lyrics, and their heavy words */
  lyricsAi: boolean;
  /** silent updates for phones and TVs */
  updates: boolean;
  /** false: the owner has cut everybody's music off */
  streams: boolean;
};
const DEFAULTS: Settings = { password: "", passwordAt: 0, signups: true, note: "", days: 90, voice: true, voiceEach: 200, humEach: 40, lyricsAi: true, updates: true, streams: true };
const KEEP = 30_000;
const LIMITS: Partial<Record<keyof Settings, [number, number]>> = { days: [1, 365], voiceEach: [0, 5000], humEach: [0, 600] };

let kept: { at: number; all: Settings } | null = null;
/** Other servers may have changed them: `fresh` asks the database, otherwise they are up to half a minute old. */
export async function settings(fresh = false): Promise<Settings> {
  if (!fresh && kept && Date.now() - kept.at < KEEP) return kept.all;
  const rows = await (await getDb()).run("SELECT key, value FROM settings");
  const all: Record<string, unknown> = { ...DEFAULTS };
  for (const r of rows) {
    const key = String(r.key) as keyof Settings;
    try { const v = JSON.parse(String(r.value)); if (key in DEFAULTS && typeof v === typeof DEFAULTS[key]) all[key] = v; } catch { /* the usual value */ }
  }
  kept = { at: Date.now(), all: all as Settings };
  return kept.all;
}

export async function saveSettings(change: Partial<Settings>): Promise<Settings> {
  const db = await getDb(), now = Date.now(), rows = Object.entries(change);
  if (rows.length) await db.batch(rows.map(([k, v]) => ["INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at", [k, JSON.stringify(v), now]]));
  return settings(true);
}

/** What the dashboard sent, made safe; null when something in it cannot be. The password has its own way in. */
export function changeOf(b: Record<string, unknown>): Partial<Settings> | null {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(b)) {
    const key = k as keyof Settings;
    if (!Object.hasOwn(DEFAULTS, k) || key === "password" || key === "passwordAt" || typeof v !== typeof DEFAULTS[key]) return null;
    const range = LIMITS[key];
    if (range && !(Number.isInteger(v) && (v as number) >= range[0] && (v as number) <= range[1])) return null;
    out[k] = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 160) : v;
  }
  return out as Partial<Settings>;
}

/** The line under the sign-in form. */
export const signInNote = (s: Settings) => s.note || (s.password || env("MUJIK_DEFAULT_PASSWORD") ? "Don’t know the password? Ask whoever told you about Mujik." : "For now every account uses the password 123456.");
