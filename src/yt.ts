/** Tiny bridge between the store and whichever YouTube player host (web iframe / native WebView) is mounted. */
export type YTCommand = { t: 'load'; id: string; start?: number } | { t: 'play' } | { t: 'pause' } | { t: 'stop' } | { t: 'seek'; s: number } | { t: 'vol'; v: number };
export type YTEvent = { playing?: boolean; pos?: number; dur?: number; ended?: boolean; /** it has just started or resumed, as opposed to a regular report */ start?: boolean; error?: number };

export const yt = {
  /** assigned by the mounted host */
  send: (_c: YTCommand) => {},
  /** assigned by the store */
  onEvent: (_e: YTEvent) => {},
};
