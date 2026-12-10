// Vercel serverless function: GET /api/yt?q=...  ->  { videos: YTVideo[] }
// The web build needs this because youtube.com does not send CORS headers; native builds call YouTube directly.
import { searchVideos } from '../src/ytSearch';

export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url).searchParams.get('q')?.trim().slice(0, 200);
  if (!q) return Response.json({ error: 'missing q' }, { status: 400 });
  try {
    const videos = await searchVideos(q);
    return Response.json(
      { videos },
      { headers: { 'cache-control': 'public, s-maxage=86400, stale-while-revalidate=604800', 'access-control-allow-origin': '*' } },
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
