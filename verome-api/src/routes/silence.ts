/**
 * GET /api/silence?s=<seconds>: a silent WAV of that length. The Android app plays it next to a YouTube song so that the lock
 * screen shows the song's real length and has a working seek bar (see src/store.tsx). Streamed, with Range support for seeking.
 */
const RATE = 8000; // 8-bit mono: one byte per sample

export function handleSilence(req: Request, searchParams: URLSearchParams): Response {
  const secs = Math.min(1800, Math.max(1, Math.ceil(Number(searchParams.get("s")) || 1)));
  const data = secs * RATE;
  const head = new Uint8Array(44);
  const view = new DataView(head.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF"); view.setUint32(4, 36 + data, true); text(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, "data"); view.setUint32(40, data, true);

  const size = 44 + data;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  const from = range ? Number(range[1]) : 0;
  const to = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });

  let at = from;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      const chunk = new Uint8Array(Math.min(65536, to + 1 - at)).fill(128); // 128 is silence in 8-bit audio
      if (at < 44) chunk.set(head.subarray(at, Math.min(44, at + chunk.length)));
      at += chunk.length;
      c.enqueue(chunk);
      if (at > to) c.close();
    },
  });
  return new Response(body, {
    status: range ? 206 : 200,
    headers: {
      "content-type": "audio/wav", "content-length": String(to - from + 1), "accept-ranges": "bytes",
      "cache-control": "public, max-age=86400", "access-control-allow-origin": "*",
      ...(range ? { "content-range": `bytes ${from}-${to}/${size}` } : {}),
    },
  });
}
