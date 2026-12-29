import { execFile } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
// Only the operator can choose sources. Never accept a URL from a listener.
const songs = new Map(Object.entries(JSON.parse(process.env.MUJIK_SOURCES || '{}')));
if (!songs.size) throw Error('Set MUJIK_SOURCES to a JSON object mapping track IDs to authorized audio URLs.');
for (const [id, source] of songs) {
  if (!/^[\w-]{11}$/.test(id) || !/^https?:$/.test(new URL(source).protocol)) throw Error('Invalid source for ' + id);
}

let active = 0;
createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'no-store');
  const id = /^\/([\w-]{11})\.mp3$/.exec(req.url)?.[1];
  if (!songs.has(id)) return res.writeHead(404).end();
  if (req.method === 'HEAD') return res.writeHead(200).end();
  if (req.method !== 'GET') return res.writeHead(405).end();
  if (active >= 2) return res.writeHead(503, { 'Retry-After': '15' }).end();
  active++;
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(), 'mujik-'));
    await run('yt-dlp', [
      '--ignore-config', '--no-playlist', '--max-filesize', '64M', '--socket-timeout', '15',
      '--retries', '2', '-f', 'bestaudio/best', '-x', '--audio-format', 'mp3',
      '-o', 'song.%(ext)s', '--', songs.get(id),
    ], { cwd: dir, timeout: 120000, windowsHide: true });
    const file = join(dir, 'song.mp3');
    const { size } = await stat(file);
    if (!size) throw Error('Empty audio');
    res.writeHead(200, {
      'Content-Type': 'audio/mpeg', 'Content-Length': size,
      'Content-Disposition': 'attachment; filename="' + id + '.mp3"',
    });
    await pipeline(createReadStream(file), res);
  } catch (err) {
    console.error('Download failed', id, err.code);
    if (!res.headersSent) res.writeHead(502).end();
    else res.destroy();
  } finally {
    active--;
    if (dir) await rm(dir, { recursive: true, force: true }).catch(console.error);
  }
}).listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1');
