/**
 * Verome API - Entry Point
 * Music API for YouTube Music, Lyrics & Streaming
 *
 * Runtime-neutral request handler (no Deno APIs), shared by:
 *   - main.ts            Deno.serve (local deno task start, Deno Deploy)
 *   - vercel-entry.ts    bundled into api/[...path].js for Vercel
 */

import { YTMusic } from "./src/services/ytmusic.ts";
import { YouTubeSearch } from "./src/services/youtube-search.ts";
import { json, corsHeaders } from "./src/helpers/response.ts";
import { html as uiHtml } from "./ui.ts";
import { countRequest } from "./src/services/load.ts";

// Routes
import { handleSearch, handleSearchSuggestions, handleYTSearch } from "./src/routes/search.ts";
import { handleContentRoutes } from "./src/routes/content.ts";
import { handleDiscoverRoutes } from "./src/routes/discover.ts";
import { handleStream, handleProxy, handleMusicFind } from "./src/routes/stream.ts";
import { handleInfoRoutes } from "./src/routes/info.ts";
import { handleFeedRoutes } from "./src/routes/feed.ts";
import { handleAccountRoutes } from "./src/routes/account.ts";
import { handleAdminRoutes } from "./src/routes/admin.ts";
import { handleOtaRoutes } from "./src/routes/ota.ts";
import { handleSilence } from "./src/routes/silence.ts";
import { handleShareRoutes } from "./src/routes/share.ts";
import { handleVoiceRoutes } from "./src/routes/voice.ts";
import { handleMeaningRoutes } from "./src/routes/meaning.ts";

// ─── Service Instances ──────────────────────────────────────

// The logo is read from disk, which only the Deno entry point can do; elsewhere the route answers 404.
let readLogo: (() => Promise<BodyInit>) | null = null;
export function setLogoReader(fn: () => Promise<BodyInit>) { readLogo = fn; }
const ytmusic = new YTMusic();
const youtubeSearch = new YouTubeSearch();

// ─── Request Handler ────────────────────────────────────────

/** Answers a request, and counts it for the dashboard. The dashboard's own requests don't count. */
export async function handler(req: Request): Promise<Response> {
  const started = Date.now(), res = await answer(req), { pathname } = new URL(req.url);
  if (req.method !== "OPTIONS" && !/^\/api\/admin(\/|$)/.test(pathname)) countRequest(req, pathname, res.status, Date.now() - started);
  return res;
}

async function answer(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const { pathname, searchParams } = url;

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (pathname === "/api/silence") return handleSilence(req, searchParams);

    // Over-the-air app updates
    const otaResponse = await handleOtaRoutes(req, pathname, searchParams);
    if (otaResponse) return otaResponse;

    // Accounts (sign-in, per-user data)
    const accountResponse = await handleAccountRoutes(req, pathname);
    if (accountResponse) return accountResponse;

    // The owner's dashboard
    const adminResponse = await handleAdminRoutes(req, url);
    if (adminResponse) return adminResponse;

    // Talking and humming
    const voiceResponse = await handleVoiceRoutes(req, pathname);
    if (voiceResponse) return voiceResponse;

    // What lyrics mean
    const meaningResponse = await handleMeaningRoutes(req, pathname);
    if (meaningResponse) return meaningResponse;

    // Links to a song
    const shareResponse = await handleShareRoutes(pathname, searchParams, ytmusic);
    if (shareResponse) return shareResponse;

    // Root - UI
    if (pathname === "/") {
      return new Response(uiHtml, { headers: { "Content-Type": "text/html", ...corsHeaders } });
    }

    // Logo
    if (pathname === "/assets/logo.png" || pathname === "/assets/Logo.png") {
      try {
        if (!readLogo) return new Response("Logo not found", { status: 404 });
        const logo = await readLogo();
        return new Response(logo, { headers: { "Content-Type": "image/png", ...corsHeaders } });
      } catch {
        return new Response("Logo not found", { status: 404 });
      }
    }

    if (pathname === "/favicon.ico") return new Response(null, { status: 204 });
    if (pathname === "/health") return json({ status: "ok", version: "2.0.0" });

    // ─── Search ─────────────────────────────────────────────
    if (pathname === "/api/search") return await handleSearch(req, searchParams, ytmusic, youtubeSearch);
    if (pathname === "/api/search/suggestions") return await handleSearchSuggestions(searchParams, ytmusic, youtubeSearch);
    if (pathname === "/api/yt_search") return await handleYTSearch(req, searchParams, youtubeSearch);

    // ─── Content (entities) ─────────────────────────────────
    const contentResponse = await handleContentRoutes(pathname, searchParams, ytmusic);
    if (contentResponse) return contentResponse;

    // ─── Discovery ──────────────────────────────────────────
    const discoverResponse = await handleDiscoverRoutes(pathname, searchParams, ytmusic, youtubeSearch);
    if (discoverResponse) return discoverResponse;

    // ─── Streaming ──────────────────────────────────────────
    if (pathname === "/api/music/find") return await handleMusicFind(searchParams, ytmusic);
    if (pathname === "/api/stream") return await handleStream(searchParams);
    if (pathname === "/api/proxy") return await handleProxy(searchParams, req);

    // ─── Info (lyrics, artist/track info) ───────────────────
    const infoResponse = await handleInfoRoutes(pathname, searchParams, ytmusic);
    if (infoResponse) return infoResponse;

    // ─── Feed ───────────────────────────────────────────────
    const feedResponse = await handleFeedRoutes(pathname, searchParams);
    if (feedResponse) return feedResponse;

    // ─── 404 ────────────────────────────────────────────────
    return json({ error: "Route not found", path: pathname }, 404);

  } catch (err) {
    console.error("Error:", err);
    return json({ error: "Internal server error", message: String(err) }, 500);
  }
}

