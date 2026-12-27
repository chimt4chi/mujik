/**
 * POST /api/lyrics/notes  { lines, to } → { notes } with one entry per line: its meaning in the language `to`, or with `to` "" its heavy
 * words (services/meaning.ts). { off }, { busy } or { down } when there is no answer. For signed-in listeners, and the owner's own check
 * (scripts/lyrics.mjs).
 */
import { json, error } from "../helpers/response.ts";
import { userFromRequest } from "../services/auth.ts";
import { signedByOwner } from "../services/bugs.ts";
import { TONGUES, canExplain, explain, known, linesOf } from "../services/meaning.ts";
import { settings } from "../services/settings.ts";
import { mayUse } from "../services/voice.ts";

export async function handleMeaningRoutes(req: Request, pathname: string): Promise<Response | null> {
  if (pathname !== "/api/lyrics/notes") return null;
  if (req.method !== "POST") return error("Use POST", 405);
  const raw = await req.text();
  const who = req.headers.has("x-bugs-sign") ? (await signedByOwner(req, raw) ? "owner" : null) : (await userFromRequest(req))?.id;
  if (!who) return error("Please sign in again.", 401);
  let b: { lines?: unknown; to?: unknown } | null = null;
  if (raw.length < 40_000) try { b = JSON.parse(raw); } catch { /* not JSON */ }
  const lines = linesOf(b?.lines), to = b?.to === "" || TONGUES.includes(b?.to as string) ? (b!.to as string) : null;
  if (!lines || to === null) return error("Send lines and a language");
  if (!(await settings()).lyricsAi || !canExplain(req)) return json({ off: true });
  const there = await known(lines, to);
  if (there) return json({ notes: there });
  if (!(await mayUse(who, "lines"))) return json({ busy: true });
  const why: string[] = [], notes = await explain(req, lines, to, why);
  return json({ ...(notes ? { notes, ...(notes.includes(null) ? { part: true } : {}) } : { down: true }), ...(who === "owner" && why.length ? { why } : {}) });
}
