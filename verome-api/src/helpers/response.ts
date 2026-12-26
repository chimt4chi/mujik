/**
 * HTTP response helpers and CORS configuration
 */

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

/** Lets Vercel's network answer the same question again by itself, for this many seconds (and with the old answer while it asks for a
 * new one). The services behind this API turn away servers that ask too often. */
export const keepFor = (seconds: number): Record<string, string> => ({ "Cache-Control": `public, max-age=300, s-maxage=${seconds}, stale-while-revalidate=${seconds * 4}` });

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders, ...headers },
  });
}

/** An answer that others will ask for too: kept, unless it is a failure, empty or a makeshift one (`few`). */
export const shared = (data: any, seconds: number, headers: Record<string, string> = {}): Response =>
  json(data, 200, data && data.success !== false && !data.error && !data.few && (data.results ?? data.data ?? data.tracks ?? [1]).length ? { ...keepFor(seconds), ...headers } : {});

export function error(message: string, status = 400): Response {
  return json({ error: message }, status);
}
