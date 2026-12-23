/**
 * Lyrics in other letters: Indian scripts written in English letters ("Khada hoon aaj bhi wahin") or in Hindi's.
 * Runs on the device. It changes the letters, not the language: nothing is translated.
 */
export type Script = 'latin' | 'deva' | 'beng' | 'guru' | 'gujr' | 'orya' | 'taml' | 'telu' | 'knda' | 'mlym' | 'other';
const BLOCKS: Script[] = ['deva', 'beng', 'guru', 'gujr', 'orya', 'taml', 'telu', 'knda', 'mlym']; // 128 characters each, from U+0900, laid out alike
export const SCRIPT_NAMES: Record<Script, string> = {
  latin: 'Abc', deva: 'हिन्दी', beng: 'বাংলা', guru: 'ਪੰਜਾਬੀ', gujr: 'ગુજરાતી', orya: 'ଓଡ଼ିଆ', taml: 'தமிழ்', telu: 'తెలుగు', knda: 'ಕನ್ನಡ', mlym: 'മലയാളം', other: 'Original',
};
const blockOf = (code: number): Script | undefined => (code >= 0x900 && code < 0xd80 ? BLOCKS[(code - 0x900) >> 7] : undefined);

/** The script most of the text is in. */
export function lettersOf(text: string): Script {
  const n = new Map<Script, number>();
  for (const ch of text) {
    const s = blockOf(ch.charCodeAt(0)) ?? (/[a-z\u00c0-\u024f]/i.test(ch) ? 'latin' : /\p{L}/u.test(ch) ? 'other' : undefined);
    if (s) n.set(s, (n.get(s) || 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'latin';
}
export const canConvert = (from: Script, to: Script) => from !== to && BLOCKS.includes(from)
  && (to === 'latin' || (to === 'deva' && (from === 'guru' || from === 'gujr' || from === 'beng')));

const PLAIN: Record<string, string> = { ख: 'क', घ: 'ग', छ: 'च', झ: 'ज', ठ: 'ट', ढ: 'ड', थ: 'त', ध: 'द', फ: 'प', भ: 'ब' };
const CHILLU: Record<string, string> = { ൺ: 'ണ്', ൻ: 'ന്', ർ: 'ര്', ൽ: 'ല്', ൾ: 'ള്', ൿ: 'ക്' };
/** Any Indian script in Devanagari letters. */
function toDeva(word: string) {
  return word.replace(/[ൺ-ൿ]/g, (c) => CHILLU[c]).replace(/ৎ/g, 'ত্').replace(/ੰ/g, 'ਂ')
    .replace(/[\u0900-\u0963\u0966-\u0d7f]/g, (c) => (c === 'ੱ' ? c : String.fromCharCode(0x900 + ((c.charCodeAt(0) - 0x900) & 0x7f))))
    .normalize('NFD')
    .replace(/ੱ(.)/g, (_, c) => (/[क-ह]/.test(c) ? `${PLAIN[c] || c}्${c}` : c)) // Punjabi's doubling mark
    .replace(/\u0921\u093c\u094d\u0939/g, '\u0922\u093c');
}

const CONS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', ळ: 'l', व: 'v',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
};
const NUKTA: Record<string, string> = { क: 'q', ज: 'z', फ: 'f', ळ: 'zh' };
const VOWELS: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri', ऍ: 'e', ऎ: 'e', ए: 'e', ऐ: 'ai', ऑ: 'o', ऒ: 'o', ओ: 'o', औ: 'au',
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'ॅ': 'e', 'ॆ': 'e', 'े': 'e', 'ै': 'ai', 'ॉ': 'o', 'ॊ': 'o', 'ो': 'o', 'ौ': 'au',
};
const WORDS: Record<string, string> = { वह: 'woh', वो: 'woh', यह: 'yeh', ये: 'yeh', 'ॐ': 'Om', पे: 'pe', न: 'na', व: 'va' };
/** c: consonant; v: its vowel, null = the unwritten "a", '' = none */
type Syl = { c: string; v: string | null; nasal?: boolean };

function wordToLatin(word: string, from: Script) {
  const d = toDeva(word);
  if (from === 'deva' && WORDS[d]) return WORDS[d];
  const syl: Syl[] = [];
  let out = '', before = '';
  for (const ch of d) {
    const last = syl[syl.length - 1];
    if (CONS[ch]) syl.push({ c: CONS[ch], v: null });
    else if (ch === '\u093c') { if (last && NUKTA[before]) last.c = NUKTA[before]; }
    else if (ch === '\u094d') { if (last) last.v = ''; }
    else if (ch === '\u0901' || ch === '\u0902') { if (last) last.nasal = true; }
    else if (VOWELS[ch]) { if (ch < '\u0915' || !last) syl.push({ c: '', v: VOWELS[ch] }); else last.v = VOWELS[ch]; }
    else if (ch === '\u0903') syl.push({ c: 'h', v: '' });
    before = ch;
  }
  const n = syl.length;
  // Northern languages leave most unwritten "a"s silent: at the end of a word, and between two sounded syllables
  if (from === 'deva' || from === 'guru' || from === 'gujr' || from === 'beng') {
    const end = syl[n - 1];
    if (n > 1 && end.v === null && !end.nasal && !(syl[n - 2].v === '' && /^[yrlv]$/.test(end.c))) end.v = '';
    for (let i = n - 2; i > 0; i--) {
      if (syl[i].v === null && !syl[i].nasal && syl[i].c && !syl[i - 1].nasal && (syl[i - 1].v !== '' || syl[i].c.startsWith(syl[i - 1].c)) && syl[i + 1].v !== '' && syl[i + 1].c) syl[i].v = '';
    }
  }
  syl.forEach((x, i) => {
    const next = syl[i + 1], final = !next;
    let v = x.v ?? (next?.c === 'h' && next.v === '' ? 'e' : 'a'); // kehna, not kahna
    if (final) v = v === 'ee' ? 'i' : x.nasal ? v : v === 'aa' ? 'a' : v === 'oo' ? 'u' : v; // bhi, nahin, but hoon
    if (x.nasal && v === 'e' && final) v = 'ei'; // mein
    out += x.c + v + (x.nasal ? (/^[pbm]/.test(next?.c || '') ? 'm' : 'n') : '');
  });
  return out.replace(/jn(?=[aeiou])/g, 'gy').replace(/chch/g, 'ch');
}

export function convertLine(text: string, from: Script, to: Script): string {
  if (!canConvert(from, to)) return text;
  const line = text.replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[\u0900-\u0963\u0970-\u0d7f]+/g, (w) => {
      const own = blockOf(w.charCodeAt(0));
      if (!own) return w;
      return to === 'deva' ? toDeva(w).normalize('NFC') : wordToLatin(w, own);
    })
    .replace(/[\u0964\u0965]/g, '.');
  return to === 'latin' ? line.replace(/[a-z]/, (c) => c.toUpperCase()) : line;
}
