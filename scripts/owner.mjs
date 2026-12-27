/** Questions only the developer may ask the server, signed with the key in your home folder (made by `npm run bugs -- setup`). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const API = (process.env.MUJIK_API || 'https://mujik-tau.vercel.app').replace(/\/+$/, '');
export const KEY = process.env.MUJIK_BUGS_KEY || path.join(os.homedir(), '.mujik', 'bugs-key.json');
export const EC = { name: 'ECDSA', namedCurve: 'P-256' };
export const stop = (msg) => { console.error(msg); process.exit(1); };

export async function call(method, target, body = '') {
  if (!fs.existsSync(KEY)) stop('This computer has no key yet. Run: npm run bugs -- setup');
  const key = await crypto.subtle.importKey('jwk', JSON.parse(fs.readFileSync(KEY, 'utf8')), EC, false, ['sign']);
  const at = Date.now();
  const sign = Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(`${method}\n${target}\n${at}\n${body}`))).toString('base64url');
  const r = await fetch(API + target, { method, headers: { 'X-Bugs-Time': String(at), 'X-Bugs-Sign': sign, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body } : {}) });
  if (r.status === 403) stop('The server does not know this computer’s key (yet). It has to be pushed after "setup", and the clock must be right.');
  if (!r.ok) stop(`The server answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r.json();
}
