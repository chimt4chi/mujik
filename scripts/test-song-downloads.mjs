import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const tone = execFileSync('ffmpeg', ['-v','error','-f','lavfi','-i','sine=duration=1','-f','wav','pipe:1']);
const source = createServer((req, res) => {
  res.writeHead(200, {'Content-Type':'audio/wav','Content-Length':tone.length}).end(tone);
});
await new Promise(resolve => source.listen(0, '127.0.0.1', resolve));
const service = spawn(process.execPath, ['scripts/song-downloads.mjs'], {
  stdio: 'inherit',
  env: { ...process.env, HOST:'127.0.0.1', PORT:'18787', MUJIK_SOURCES: JSON.stringify({
    testTrack01: 'http://127.0.0.1:' + source.address().port + '/tone.wav',
  }) },
});
try {
  await delay(500);
  const base = 'http://127.0.0.1:18787/';
  assert.equal((await fetch(base + 'testTrack02.mp3')).status, 404);
  const url = base + 'testTrack01.mp3';
  assert.equal((await fetch(url, {method:'HEAD'})).status, 200);
  const r = await fetch(url);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'audio/mpeg');
  const codec = execFileSync('ffprobe', ['-v','error','-show_entries','stream=codec_name','-of','csv=p=0','pipe:0'], {input:Buffer.from(await r.arrayBuffer())});
  assert.equal(codec.toString().trim(), 'mp3');
  console.log('Song download passed');
} finally {
  service.kill();
  source.close();
}
