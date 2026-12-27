/** Opens the owner's dashboard without its password, to choose one or when it was forgotten: `node scripts/admin.mjs`. The key in your home folder signs for a link that works once, for five minutes. */
import { spawn } from 'node:child_process';
import { API, call } from './owner.mjs';

const { code } = await call('POST', '/api/admin/link');
const url = `${API}/api/admin#${code}`;
if (process.argv.includes('--print')) console.log(url);
else {
  const [cmd, ...args] = process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url] : [process.platform === 'darwin' ? 'open' : 'xdg-open', url];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => console.log(`Open this within five minutes: ${url}`)).unref();
  console.log('Opening the Mujik dashboard. This browser then stays signed in for 30 days.');
}
