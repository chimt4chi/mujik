/**
 * Product analytics on the web (Vercel Web Analytics).
 *
 * Needs Web Analytics switched on for the project in the Vercel dashboard;
 * until it is, the collector script 404s and nothing is recorded. Off Vercel
 * (local `expo start`, any other host) the package runs in development mode
 * and only logs to the console.
 *
 * Mirrors `analytics.ts`, which is the no-op used by the native builds.
 */
import { inject, pageview, track as send } from '@vercel/analytics';

export type Props = Record<string, string | number | boolean | null | undefined>;

let started = false;
let path = '';

/** Loads the collector. Safe to call many times. */
export function startAnalytics(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  // The app is a single URL with in-app tabs, so page views are sent by hand.
  inject({ disableAutoTrack: true });
  if (path) view(path);
}

const view = (p: string) => {
  try { pageview({ route: p, path: p }); } catch {}
};

/** Reports an in-app screen as a page view (the web app is one URL with tabs). */
export function screen(p: string): void {
  if (p === path) return;
  path = p;
  if (!started) return void startAnalytics(); // start() sends the first view itself
  view(p);
}

/** Reports a custom event, e.g. track('play', { title, artist }). */
export function track(event: string, props?: Props): void {
  if (!started) startAnalytics();
  try {
    const clean: Record<string, string | number | boolean | null> = {};
    for (const [k, v] of Object.entries(props || {})) if (v !== undefined) clean[k] = v;
    send(event, clean);
  } catch {}
}
