/**
 * Over-the-air updates for the mobile app (Expo Updates protocol, no Expo account involved).
 *   GET /api/ota/manifest
 * and the files to install the app with, for the website's "Get the app" window:
 *   GET /api/app                -> { android: { url, version, mb }, windows, deb, linux, iphone }
 *
 * The OTA workflow (.github/workflows/ota-update.yml) publishes each update to the "ota" branch of the GitHub repository:
 * <runtimeVersion>/manifest.json (for iPhones <runtimeVersion>/ios/manifest.json) plus the bundle and assets it points to. Installed apps ask this route for the newest update of
 * their runtime version, and it answers with that manifest in the multipart format the app expects. GitHub only stores the files;
 * this route exists because a static host can't set the response headers the update protocol needs.
 */
import { env } from "../db/index.ts";
import { json, keepFor } from "../helpers/response.ts";
import { appFiles } from "../services/downloads.ts";
import { settings } from "../services/settings.ts";

const repo = () => env("OTA_REPO") || (env("VERCEL_GIT_REPO_OWNER") && env("VERCEL_GIT_REPO_SLUG") ? `${env("VERCEL_GIT_REPO_OWNER")}/${env("VERCEL_GIT_REPO_SLUG")}` : "chimt4chi/mujik");
const rawBase = () => (env("OTA_RAW_BASE") || `https://raw.githubusercontent.com/${repo()}/ota`).replace(/\/+$/, "");

const headers = (boundary: string) => ({
  "content-type": `multipart/mixed; boundary=${boundary}`,
  "expo-protocol-version": "1",
  "expo-sfv-version": "0",
  "cache-control": "private, max-age=0",
});

/** One multipart section. */
const part = (boundary: string, name: string, json: unknown) =>
  `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\nContent-Type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(json)}\r\n`;

function multipart(parts: [string, unknown][]) {
  const boundary = `mujik-${crypto.randomUUID()}`;
  const body = parts.map(([n, v]) => part(boundary, n, v)).join("") + `--${boundary}--\r\n`;
  return new Response(body, { status: 200, headers: headers(boundary) });
}

const noUpdate = () => multipart([["directive", { type: "noUpdateAvailable" }]]);

export async function handleOtaRoutes(req: Request, pathname: string, searchParams: URLSearchParams): Promise<Response | null> {
  if (pathname === "/api/app") {
    const files = await appFiles();
    return json(files, 200, files.android ? keepFor(600) : {});
  }
  if (pathname !== "/api/ota/manifest") return null;
  if (req.method !== "GET") return new Response("Use GET", { status: 405 });

  const platform = req.headers.get("expo-platform") || searchParams.get("platform");
  const runtime = req.headers.get("expo-runtime-version") || searchParams.get("runtime-version");
  if (platform !== "android" && platform !== "ios") return new Response("Updates are published for Android and iOS", { status: 404 });
  // the runtime version is used in a URL: accept plain version strings only
  if (!runtime || !/^[0-9A-Za-z._-]{1,64}$/.test(runtime)) return new Response("Missing or invalid runtime version", { status: 400 });

  // the owner can hold updates back; without a database they go on
  if (!(await settings().then((s) => s.updates, () => true))) return noUpdate();

  let manifest: { id?: string } | null = null;
  try {
    const r = await fetch(`${rawBase()}/${runtime}/${platform === "ios" ? "ios/" : ""}manifest.json`);
    if (r.status === 404) return noUpdate(); // nothing published for this version of the app
    if (!r.ok) return new Response("Update storage is unavailable", { status: 502 });
    manifest = await r.json();
  } catch {
    return new Response("Update storage is unavailable", { status: 502 });
  }
  if (!manifest?.id) return new Response("Invalid update", { status: 502 });
  if (req.headers.get("expo-current-update-id") === manifest.id) return noUpdate();
  return multipart([["manifest", manifest], ["extensions", { assetRequestHeaders: {} }]]);
}