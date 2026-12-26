/**
 * Links to a song: /song/<id>?t=<title>&a=<artist> (made in src/sent.ts)
 *
 * /song/:id      the page behind the link. Chat apps read its name and cover from it; people are sent on to the player.
 * /api/song/:id  the song itself, for the app of the one who opens the link.
 *
 * An id is that of a YouTube recording. For a song from elsewhere it is something else, and the title and artist in the link do.
 */

import { json, corsHeaders, keepFor, shared } from "../helpers/response.ts";
import { matchRoute } from "../helpers/router.ts";
import type { YTMusic } from "../services/ytmusic.ts";

const RECORDING = /^[\w-]{11}$/;
const known = (id: string) => RECORDING.test(id) && !id.startsWith("audius-");
const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The largest cover that Google's servers give out reliably. */
const large = (url: string) => /googleusercontent|ggpht/.test(url) ? url.replace(/=w\d+-h\d+.*$/, "=w544-h544-l90-rj") : url;

async function page(id: string, searchParams: URLSearchParams, ytmusic: YTMusic): Promise<Response> {
  const said = (k: string) => (searchParams.get(k) || "").trim().slice(0, 120);
  // chat apps wait a few seconds at most: without an answer the names in the link have to do
  const wait = new Promise<null>((done) => setTimeout(() => done(null), 3000));
  const song = known(id) ? await Promise.race([ytmusic.getOne(id).catch(() => null), wait]) : null;
  const title = said("t") || song?.title || "A song on Mujik", artist = said("a") || (song?.artists || []).map((a: any) => a.name).join(", ");
  const own = song?.thumbnails?.slice(-1)[0] || (known(id) ? { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, width: 480, height: 360 } : { url: "" });
  const cover = large(own.url);
  const to = "/?song=" + encodeURIComponent(id) + ["t", "a"].map((k) => said(k) && `&${k}=${encodeURIComponent(said(k))}`).join("");
  // with its size, chat apps show the poster large the very first time a link is sent
  const size = cover !== own.url ? [544, 544] : own.width && own.height ? [own.width, own.height] : null;
  const about = artist ? `${artist} · Listen on Mujik` : "Listen on Mujik";
  const meta = Object.entries({
    "og:site_name": "Mujik", "og:type": "music.song", "og:title": title, "og:description": about, "og:image": cover || "https://mujik-tau.vercel.app/icon-512.png",
    ...(size && { "og:image:width": String(size[0]), "og:image:height": String(size[1]) }), "og:image:alt": `${title} – cover`,
    "twitter:card": cover ? "summary_large_image" : "summary", ...(cover && { "twitter:image": cover }), "twitter:title": title, "twitter:description": about,
  }).map(([k, v]) => `<meta ${k.startsWith("og:") ? "property" : "name"}="${k}" content="${escape(v)}">`).join("\n");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#15101E">
<title>${escape(artist ? `${title} · ${artist}` : title)}</title>
<meta name="description" content="${escape(about)}">
${meta}
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#15101E;font:700 17px system-ui,sans-serif}a{color:#F7F1FF}</style>
<script>location.replace(${JSON.stringify(to).replace(/</g, "\\u003c")})</script>
</head><body><noscript><a href="${escape(to)}">Listen to ${escape(title)}</a></noscript></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", ...corsHeaders, ...(song || !known(id) ? keepFor(7 * 86400) : {}) } });
}

export async function handleShareRoutes(pathname: string, searchParams: URLSearchParams, ytmusic: YTMusic): Promise<Response | null> {
  const one = matchRoute(pathname, "/api/song/:id");
  if (one) {
    if (!known(one.id)) return json({ error: "Not a recording" }, 404);
    const song = await ytmusic.getOne(one.id);
    return song ? shared({ success: true, song }, 30 * 86400) : json({ error: "Song not found" }, 404);
  }
  // Vercel hands over the address as it was asked for; should that ever change, the id still comes along by itself (vercel.json)
  const id = matchRoute(pathname, "/song/:id")?.id ?? (pathname.startsWith("/api/[") ? searchParams.get("id") : null);
  return id && /^[\w-]{4,60}$/.test(id) ? page(id, searchParams, ytmusic) : null;
}
