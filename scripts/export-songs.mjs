import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// Public files only. Keep the source URLs out of the export and build logs.
const entries = Object.entries(JSON.parse(process.env.MUJIK_SOURCES || '{}'));
const out = 'dist/song-files';
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'mujik-export-'));
const run = (cmd, args) => execFileSync(cmd, args, { timeout: 180000, stdio: 'ignore' });
try {
  let downloader = 'yt-dlp', encoder = 'ffmpeg';
  if (entries.length && process.env.VERCEL === '1') {
    run('python3', ['-m', 'venv', tmp]);
    const python = join(tmp, 'bin/python');
    run(python, ['-m', 'pip', 'install', 'yt-dlp', 'imageio-ffmpeg']);
    downloader = join(tmp, 'bin/yt-dlp');
    encoder = execFileSync(python, ['-c', 'import imageio_ffmpeg as f; print(f.get_ffmpeg_exe())'], { encoding: 'utf8' }).trim();
  }
  for (const [id, url] of entries) {
    if (!/^[\w-]{11}$/.test(id) || typeof url !== 'string' || !/^https?:\/\//.test(url)) throw Error('Invalid catalog entry');
    const input = join(tmp, id);
    const output = join(out, id + '.mp3');
    try {
      run(downloader, ['--ignore-config', '--no-playlist', '--max-filesize', '64M', '-f', 'bestaudio/best', '-o', input, '--', url]);
      run(encoder, ['-v', 'error', '-y', '-i', input, '-vn', '-map_metadata', '-1', '-codec:a', 'libmp3lame', '-b:a', '192k', output]);
      if (!statSync(output).size) throw Error();
    } catch {
      throw Error('Could not prepare authorized track ' + id);
    }
  }
  writeFileSync(join(out, 'catalog.json'), JSON.stringify(entries.map(([id]) => id)));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
