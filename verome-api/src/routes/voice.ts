/**
 * The voice screen's questions, for signed-in listeners only.
 *
 * GET  /api/voice        what works here: { talk, words, hum }
 * POST /api/voice/ask    { words, playing, offered, said, langs } → a plan
 * POST /api/voice/words  a recording of somebody speaking → { words }
 * POST /api/voice/hum    a recording of somebody humming → { tunes }
 */
import { json, error, keepFor } from "../helpers/response.ts";
import { userFromRequest } from "../services/auth.ts";
import { able, askedOf, mayUse, nameTune, understand, Use, wordsIn } from "../services/voice.ts";

const MAX_SOUND = 2_000_000, SOUND = /^audio\/(wav|x-wav|wave|mp4|m4a|x-m4a|aac)\b/;

export async function handleVoiceRoutes(req: Request, pathname: string): Promise<Response | null> {
  if (pathname !== "/api/voice" && !pathname.startsWith("/api/voice/")) return null;
  if (pathname === "/api/voice") return json(await able(req), 200, keepFor(300));
  const what = ({ "/api/voice/ask": "talk", "/api/voice/words": "words", "/api/voice/hum": "hum" } as Record<string, Exclude<Use, "lines">>)[pathname];
  if (!what) return json({ error: "Route not found", path: pathname }, 404);
  if (req.method !== "POST") return error("Use POST", 405);
  const user = await userFromRequest(req);
  if (!user) return error("Please sign in again.", 401);
  if (!(await able(req))[what]) return json({ off: true });

  if (what === "talk") {
    const text = await req.text();
    let asked = null;
    if (text.length < 20_000) try { asked = askedOf(JSON.parse(text)); } catch { /* not JSON */ }
    if (!asked) return error("Nothing was said");
    if (!(await mayUse(user.id, what))) return json({ busy: true });
    const plan = await understand(req, asked);
    return json(plan ? { plan } : { down: true });
  }

  const type = (req.headers.get("Content-Type") || "").toLowerCase();
  if (!SOUND.test(type)) return error("Send a WAV or M4A recording", 415);
  const sound = new Uint8Array(await req.arrayBuffer());
  if (sound.length < 2000) return error("The recording is empty");
  if (sound.length > MAX_SOUND) return error("Too large", 413);
  if (!(await mayUse(user.id, what))) return json({ busy: true });
  if (what === "words") {
    const words = await wordsIn(req, sound, type.split(";")[0]);
    return json(words === null ? { down: true } : { words });
  }
  const tunes = await nameTune(sound, type.split(";")[0]);
  return json(typeof tunes === "string" ? { [tunes]: true } : { tunes });
}
