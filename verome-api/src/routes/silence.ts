/**
 * GET /api/silence?s=<seconds>: a silent MP3 of that length. The Android app plays it next to a YouTube song so that the lock
 * screen shows the song's real length and has a working seek bar (see src/store.tsx). Streamed, with Range support for seeking.
 * As small as MP3 gets (1 KB a second): on a slow connection it must not hold up the song, or Android suspends the locked app.
 */
const FRAME = 72; // bytes in one 72 ms frame: MPEG 2.5 layer III, 8 kbit/s, 8 kHz, mono
const HEADER = [0xff, 0xe3, 0x18, 0xc4]; // the rest of a silent frame is zeros

export function handleSilence(req: Request, searchParams: URLSearchParams): Response {
  const secs = Math.min(1800, Math.max(1, Math.ceil(Number(searchParams.get("s")) || 1)));
  const size = Math.ceil((secs * 1000) / FRAME) * FRAME;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  const from = range ? Number(range[1]) : 0;
  const to = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });

  let at = from;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      const chunk = new Uint8Array(Math.min(65536, to + 1 - at));
      for (let i = 0; i < chunk.length; i++) {
        const k = (at + i) % FRAME;
        if (k < HEADER.length) chunk[i] = HEADER[k];
      }
      at += chunk.length;
      c.enqueue(chunk);
      if (at > to) c.close();
    },
  });
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      "content-type": "audio/mpeg", "content-length": String(to - from + 1), "accept-ranges": "bytes",
      "cache-control": "public, max-age=86400", "access-control-allow-origin": "*",
      ...(range ? { "content-range": `bytes ${from}-${to}/${size}` } : {}),
    },
  });
}
