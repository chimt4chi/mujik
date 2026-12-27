/** Tries the lyrics translation on the server with lines made up for it: `node scripts/lyrics.mjs [language]`. Signed with the owner's key. */
import { call } from './owner.mjs';

const lines = ['Teri galiyon mein dil mera kho gaya', 'Raat bhar chaand se baatein karta raha', 'तेरे बिना ये शहर सूना लगता है', 'बारिश में भी आँखें प्यासी हैं', 'Warna zindagi ek khaali kitaab hai', 'Oh oh oh',
  'Dil de boohe khulle ne tere layi', 'I left my heart on the midnight train', 'You were the shelter, you were the storm', 'Eres el fuego que nunca se apaga'];
const to = process.argv[2] ?? 'English';
const ask = async (to) => { const t = Date.now(), r = await call('POST', '/api/lyrics/notes', JSON.stringify({ lines, to })); return { ...r, secs: ((Date.now() - t) / 1000).toFixed(1) }; };
const [meaning, weight] = await Promise.all([ask(to), ask('')]);
lines.forEach((l, i) => console.log(`${l}\n    ${meaning.notes?.[i] ?? '?'}\n    ${weight.notes?.[i]?.map(([k, n]) => l.split(' ')[k] + '*'.repeat(n)).join('  ') ?? '?'}`));
for (const [what, r] of [['translation', meaning], ['heavy words', weight]]) console.log(`${what}: ${r.notes ? (r.part ? 'partly' : 'complete') : Object.keys(r)[0]}, ${r.secs} s${(r.why ?? []).map((x) => `\n    ${x}`).join('')}`);
