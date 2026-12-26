/** Tiny bridge between the store and whichever YouTube player host (web iframe / native WebView) is mounted. */
export type YTCommand = { t: 'load'; id: string; start?: number } | { t: 'play' } | { t: 'pause' } | { t: 'stop' } | { t: 'seek'; s: number } | { t: 'vol'; v: number };
export type YTEvent = { playing?: boolean; pos?: number; dur?: number; ended?: boolean; /** it has just started or resumed, as opposed to a regular report */ start?: boolean; error?: number; /** Android shut the player's page down; a new, empty one takes its place */ gone?: boolean; /** the sound stands still until more has loaded */ wait?: boolean };

export const yt = {
  /** assigned by the mounted host */
  send: (_c: YTCommand) => {},
  /** assigned by the native host: runs a script in the player's page; false while there is none yet */
  run: (_js: string): boolean => false,
  /** assigned by draw.ts: a picture that the page has drawn */
  onCard: (_c: { card: number; data?: string }) => {},
  /** assigned by the native host: throws the player's page away and starts a new one */
  reset: () => {},
  /** assigned by the store */
  onEvent: (_e: YTEvent) => {},
};
