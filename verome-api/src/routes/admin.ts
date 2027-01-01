/**
 * The owner's dashboard (see services/admin.ts for who gets in).
 *
 * GET  /api/admin            the page; it holds no data
 * POST /api/admin/link       signed with the owner's key, or from a browser that is in → { code, qr }
 * POST /api/admin/open       { code } → the cookie
 * POST /api/admin/enter      { password } → the cookie
 * POST /api/admin/secret     { password }                        a new admin password
 * GET  /api/admin/live|people|load|reports|downloads|settings
 * POST /api/admin/settings   { … }                               what services/settings.ts knows
 * POST /api/admin/password   { password, everyone, signOut }     the shared password
 * POST /api/admin/person     { id, do, password? }
 * POST /api/admin/start      { user, device }                 lifts a cut, and the music goes on there
 * POST /api/admin/reports    { id, status, version }
 * POST /api/admin/signout    everybody
 * POST /api/admin/end        { id } ends one browser's way in; without an id, this one's
 */
import qr from "qrcode-generator";
import { page } from "../../admin-page.ts";
import { ADMIN_DAYS, adminOf, browsers, change, type Deed, endBrowser, enter, goodPassword, goodSecret, hasSecret, live, newLink, openLink, people, setSecret, sharePassword, signOutAll } from "../services/admin.ts";
import { randomHex } from "../services/auth.ts";
import { closeReports, listReports, signedByOwner } from "../services/bugs.ts";
import { silence, start } from "../services/devices.ts";
import { listDownloads } from "../services/downloads.ts";
import { load } from "../services/load.ts";
import { changeOf, saveSettings, type Settings, settings, signInNote } from "../services/settings.ts";

const SAFE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
// no CORS headers: other websites have no business here
const answer = (data: unknown, status = 200, more: Record<string, string> = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...SAFE, ...more } });
const no = (error: string, status = 400) => answer({ error }, status);
const cookie = (value: string, seconds: number) => ({ "Set-Cookie": `mujik_admin=${value}; Path=/api/admin; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict` });
const DEEDS = ["block", "unblock", "signout", "password", "shared", "delete", "cut", "uncut"];

/** "Chrome on Windows", to tell the owner's browsers apart. */
const browserName = (ua: string) => {
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iPhone" : /Windows/.test(ua) ? "Windows" : /Mac/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "a device";
  return `${/Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser"} on ${os}`;
};
const shown = ({ password, ...s }: Settings) => ({ ...s, changed: !!password, autoNote: signInNote({ ...s, password, note: "" }) });

export async function handleAdminRoutes(req: Request, url: URL): Promise<Response | null> {
  const { pathname } = url;
  if (pathname !== "/api/admin" && !pathname.startsWith("/api/admin/")) return null;
  const at = pathname.slice("/api/admin/".length), post = req.method === "POST";
  if (!at) {
    if (req.method !== "GET" && req.method !== "HEAD") return no("Use GET", 405);
    const nonce = randomHex(16);
    return new Response(page(nonce), { headers: {
      "Content-Type": "text/html; charset=utf-8", ...SAFE, "X-Frame-Options": "DENY",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
    } });
  }
  try {
    const raw = post ? await req.text() : "";
    if (raw.length > 10_000) return no("Too large", 413);
    if (at === "link" && post && req.headers.has("x-bugs-sign")) return await signedByOwner(req, raw) ? answer({ code: await newLink() }) : no("Not allowed", 403);
    // a page elsewhere can neither send this header nor the cookie
    if (post ? req.headers.get("x-mujik-admin") !== "1" : req.method !== "GET") return no("Not allowed", 403);
    let b: Record<string, unknown> = {};
    if (raw) try { const v = JSON.parse(raw); if (v && typeof v === "object" && !Array.isArray(v)) b = v; } catch { return no("Not JSON"); }

    if (at === "open" && post) {
      const token = await openLink(String(b.code ?? ""), browserName(req.headers.get("user-agent") ?? ""));
      return token ? answer({ ok: true }, 200, cookie(token, ADMIN_DAYS * 86_400)) : no("This link was used already or is older than five minutes.", 403);
    }
    if (at === "enter" && post) {
      if (typeof b.password !== "string" || !b.password || b.password.length > 200) return no("Enter the admin password.");
      const from = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
      const r = await enter(b.password, from, browserName(req.headers.get("user-agent") ?? ""));
      return "token" in r ? answer({ ok: true }, 200, cookie(r.token, ADMIN_DAYS * 86_400)) : no(r.error, r.status);
    }
    const me = await adminOf(req);
    if (!me) return no("Not allowed", 401);

    if (!post) {
      if (at === "live") return answer(await live());
      if (at === "people") return answer({ people: await people() });
      if (at === "load") return answer(await load());
      if (at === "reports") return answer({ reports: await listReports("all") });
      if (at === "downloads") return answer(await listDownloads());
      if (at === "settings") return answer({ settings: shown(await settings(true)), browsers: await browsers(me), secret: await hasSecret() });
      return no("Not found", 404);
    }
    if (at === "link") {
      const code = await newLink(), link = `${req.headers.get("origin") ?? url.origin}/api/admin#${code}`, q = qr(0, "M");
      q.addData(link); q.make();
      const n = q.getModuleCount();
      return answer({ link, qr: Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (q.isDark(y, x) ? 1 : 0)).join("")).join("") });
    }
    if (at === "secret") {
      if (!goodSecret(b.password)) return no("Use at least 10 characters.");
      await setSecret(b.password, me);
      return answer({ ok: true });
    }
    if (at === "end") {
      await endBrowser(typeof b.id === "string" ? b.id : me.slice(0, 16));
      return answer({ ok: true }, 200, typeof b.id === "string" ? {} : cookie("", 0));
    }
    if (at === "signout") { await signOutAll(); return answer({ ok: true }); }
    if (at === "settings") {
      const c = changeOf(b);
      if (!c) return no("That value is not possible.");
      const saved = await saveSettings(c);
      if (c.streams === false) await silence();
      return answer({ settings: shown(saved) });
    }
    if (at === "password") {
      if (!goodPassword(b.password)) return no("Use at least 6 characters.");
      await sharePassword(b.password, b.everyone === true, b.signOut === true);
      return answer({ ok: true });
    }
    if (at === "person") {
      if (!DEEDS.includes(String(b.do))) return no("Unknown action");
      if (b.do === "password" && !goodPassword(b.password)) return no("Use at least 6 characters.");
      return await change(String(b.id ?? ""), b.do as Deed, String(b.password ?? "")) ? answer({ ok: true }) : no("This account no longer exists.", 404);
    }
    if (at === "start") return answer({ started: await start(String(b.user ?? ""), String(b.device ?? "")) });
    if (at === "reports") {
      if (b.status !== "fixed" && b.status !== "dismissed" && b.status !== "open") return no("Unknown status");
      return answer({ closed: await closeReports([String(b.id ?? "")], b.status, String(b.version ?? "")) });
    }
    return no("Not found", 404);
  } catch (err) {
    console.error("Admin error:", err);
    return no("Something went wrong. Try again.", 500);
  }
}
