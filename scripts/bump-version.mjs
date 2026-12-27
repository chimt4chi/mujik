// Run by the pre-commit hook: raises the last number of version.json and adds it to the commit. The app, the website, the APK and the
// Windows installer all take their version from that file. (Which updates an installed app may receive is decided by "runtimeVersion"
// in app.json instead, so a new version number never cuts off phones that already have the app.)
// The heading "## Next" of a committed CHANGELOG.md becomes that number, and so does "next" in updates.json, which makes the update a
// normal one: listeners are told about it and asked to restart. Any other update is silent.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const staged = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
// nothing to number, or the version was set by hand in this commit
if (staged.length && !staged.includes('version.json')) {
  const [major, minor, patch] = JSON.parse(readFileSync('version.json', 'utf8')).version.split('.').map(Number);
  const version = `${major}.${minor}.${patch + 1}`;
  writeFileSync('version.json', JSON.stringify({ version }, null, 2) + '\n');
  git('add', 'version.json');
  console.log(`version ${version}`);
}
if (staged.includes('updates.json') && JSON.parse(readFileSync('updates.json', 'utf8')).announce === 'next') {
  writeFileSync('updates.json', JSON.stringify({ announce: JSON.parse(readFileSync('version.json', 'utf8')).version }, null, 2) + '\n');
  git('add', 'updates.json');
}
if (staged.includes('CHANGELOG.md')) {
  const text = readFileSync('CHANGELOG.md', 'utf8'), { version } = JSON.parse(readFileSync('version.json', 'utf8'));
  if (/^## Next\r?$/m.test(text)) {
    writeFileSync('CHANGELOG.md', text.replace(/^## Next(\r?)$/m, `## ${version}$1`));
    git('add', 'CHANGELOG.md');
  }
}
