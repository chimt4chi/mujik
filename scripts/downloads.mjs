/**
 * Who downloaded the app from the website's "Get the app" window.
 *
 *   node scripts/downloads.mjs          how often each app was downloaded, and by which accounts
 *   node scripts/downloads.mjs csv      the accounts as a table for Excel: node scripts/downloads.mjs csv > downloads.csv
 *
 * A download counts when its button is pressed. Accounts are personal data: don't put this list in the project, which is public.
 */
import { call, stop } from './owner.mjs';

const NAMES = { android: 'Android', tv: 'Android TV', iphone: 'iPhone', windows: 'Windows', deb: 'Linux (.deb)', linux: 'Linux (AppImage)' };
const name = (app) => NAMES[app] ?? app;
const pad = (n) => String(n).padStart(2, '0');
const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
// what a listener's browser sent is shown as plain text only
const plain = (s) => String(s ?? '').replace(/[^\p{L}\p{N}\p{P}\p{S} ]/gu, '');

const what = process.argv[2] ?? 'list';
if (what !== 'list' && what !== 'csv') stop('Use: node scripts/downloads.mjs [csv]');
const { apps, accounts, users, downloaders } = await call('GET', '/api/downloads');
if (what === 'csv') {
  // a cell that starts like a formula would be run by Excel
  const cell = (v) => { const s = plain(v); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  console.log(['Account', 'App', 'Version', 'Times', 'Last download', 'Device'].map(cell).join(','));
  for (const r of accounts) console.log([r.account, name(r.app), r.version, r.times, day(r.last), r.device].map(cell).join(','));
} else if (!apps.length) console.log('No downloads yet.');
else {
  console.log(`${downloaders} of ${users} accounts downloaded an app.\n`);
  for (const a of apps) console.log(`${name(a.app).padEnd(18)}${String(a.times).padStart(5)} ×  by ${a.accounts} account${a.accounts === 1 ? '' : 's'}`);
  const wide = Math.min(40, Math.max(...accounts.map((r) => plain(r.account).length)));
  console.log('\nBy account, the newest first:');
  for (const r of accounts) console.log(`${day(r.last)}  ${plain(r.account).padEnd(wide)}  ${name(r.app)}${r.version ? ' ' + plain(r.version) : ''}${r.times > 1 ? `, ${r.times} ×` : ''}  (${plain(r.device)})`);
}
