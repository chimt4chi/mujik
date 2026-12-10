/**
 * Keyless YouTube search through the same internal endpoint youtube.com's own search page uses.
 * Not an official API: no quota, but the response shape can change without notice.
 * Pure fetch + parsing (no React Native imports) so the Vercel proxy in /api can share it.
 */
export type YTVideo = { id: string; title: string; channel: string; secs: number };

const ENDPOINT = 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';
const CLIENT = { clientName: 'WEB', clientVersion: '2.20241210.01.00', hl: 'en', gl: 'US' };
const VIDEOS_ONLY = 'EgIQAQ=='; // search filter: type = video

const toSecs = (s?: string) =>
  (s || '').split(':').reduce((acc, p) => acc * 60 + (Number(p) || 0), 0);

export async function searchVideos(query: string): Promise<YTVideo[]> {
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ context: { client: CLIENT }, query, params: VIDEOS_ONLY }),
  });
  if (!r.ok) throw new Error(`YouTube search error ${r.status}`);
  const out: YTVideo[] = [];
  // videoRenderer objects sit deep in nested section lists; walk the tree instead of hard-coding the path.
  const walk = (o: any) => {
    if (!o || typeof o !== 'object' || out.length >= 20) return;
    const v = o.videoRenderer;
    if (v?.videoId) {
      out.push({
        id: v.videoId,
        title: v.title?.runs?.[0]?.text || '',
        channel: v.ownerText?.runs?.[0]?.text || '',
        secs: toSecs(v.lengthText?.simpleText),
      });
      return;
    }
    for (const k in o) walk(o[k]);
  };
  walk(await r.json());
  return out;
}
