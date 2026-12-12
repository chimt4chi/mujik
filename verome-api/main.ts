/**
 * Verome API - Deno entry point
 * Music API for YouTube Music, Lyrics & Streaming
 *
 * Run: deno task start
 * Dev: deno task dev
 * Deploy: deno task deploy
 * (On Vercel the same handler is served through vercel-entry.ts; see README.)
 */
import { handler, setLogoReader } from "./handler.ts";

setLogoReader(() => Deno.readFile(new URL("./assets/Logo.png", import.meta.url)));

const PORT = parseInt(Deno.env.get("PORT") || "8000");
console.log(`Verome API v2.0.0 running on http://localhost:${PORT}`);
Deno.serve({ port: PORT }, handler);