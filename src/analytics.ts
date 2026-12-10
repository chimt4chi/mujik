/**
 * Product analytics.
 *
 * This is the native (iOS/Android) build: Vercel Web Analytics is a browser
 * product, so every call here does nothing. The web build replaces this whole
 * module with `analytics.web.ts`, which keeps the same three functions.
 */
export type Props = Record<string, string | number | boolean | null | undefined>;

/** Loads the collector. Safe to call many times. */
export function startAnalytics(): void {}

/** Reports an in-app screen as a page view (the web app is one URL with tabs). */
export function screen(_path: string): void {}

/** Reports a custom event, e.g. track('play', { title, artist }). */
export function track(_event: string, _props?: Props): void {}
