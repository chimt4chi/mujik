/**
 * What the lines of a song mean in the listener's language, and which words carry the weight. The server works both out once per song
 * (verome-api/src/services/meaning.ts); the latest ones stay on the device. Until its answer is here, and without one, a short list of
 * words that weigh something in most songs decides what stands out.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authFetch } from './auth';
import { after } from './timers';

/** [place of the word in its line, how much it weighs] */
export type Weights = [number, 1 | 2][];
/** The languages to choose from, as the server knows them, with their own names. */
export const TONGUES: Record<string, string> = {
  English: 'English', Hindi: 'हिन्दी', Punjabi: 'ਪੰਜਾਬੀ', Tamil: 'தமிழ்', Telugu: 'తెలుగు', Bengali: 'বাংলা', Marathi: 'मराठी', Kannada: 'ಕನ್ನಡ',
  Malayalam: 'മലയാളം', Korean: '한국어', Spanish: 'Español', Japanese: '日本語',
};

/* ---------- The language chosen, for every song; '' = no translation ---------- */
const KEY = 'mujik.lyricTongue';
let tongue = '';
const subs = new Set<() => void>();
export function setTongue(x: string, save = true) {
  tongue = x;
  if (save) (x ? AsyncStorage.setItem(KEY, x) : AsyncStorage.removeItem(KEY)).catch(() => {});
  subs.forEach((f) => f());
}
AsyncStorage.getItem(KEY).then((v) => { if (v && v in TONGUES) setTongue(v, false); }).catch(() => {});
export const useTongue = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => tongue, () => '');

/* ---------- Words that weigh something nearly everywhere ---------- */
const HEAVY = 'love heart forever goodbye die soul dil ishq pyaar pyar mohabbat judaai jaan rabba amor corazón corazon siempre alma दिल इश्क़ इश्क प्यार मोहब्बत जान जुदाई ਦਿਲ ਇਸ਼ਕ ਪਿਆਰ 사랑 愛';
const WEIGHTY = `alone lonely broken break tears cry pain hurt lost dream dreams fire burn burning storm rain night dark light home world life never always free
  hope kiss angel heaven sorry miss alive wild crazy zindagi yaad yaadein aansu dard khwab khwaab sapna sapne raat tanha tanhai junoon deewana deewani duniya
  aankhein saansein baarish khuda sanam sajna sohneya akh naina noche fuego vida sueño dolor sola solo
  ज़िंदगी जिंदगी याद यादें आँसू आंसू दर्द ख्वाब ख़्वाब सपना सपने रात तन्हा तन्हाई जुनून दीवाना दुनिया आँखें आंखें साँसें बारिश खुदा सनम सजना ਰਾਤ ਯਾਦ ਅੱਖ ਜ਼ਿੰਦਗੀ`;
const plain = (w: string) => w.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const LIST = new Map<string, 1 | 2>([...WEIGHTY.split(/\s+/).map((w) => [plain(w), 1] as [string, 1]), ...HEAVY.split(' ').map((w) => [plain(w), 2] as [string, 2])]);
export const wordsOf = (line: string) => line.split(/\s+/).filter(Boolean);
export function usualWeights(line: string): Weights {
  const found = wordsOf(line).flatMap((w, i): Weights => { const n = LIST.get(plain(w)); return n ? [[i, n]] : []; });
  return found.sort((a, b) => b[1] - a[1]).slice(0, 2).sort((a, b) => a[0] - b[0]);
}

/* ---------- The server's answers ---------- */
type Notes = (string | Weights | null)[];
type Answer = { notes?: Notes; part?: boolean; off?: boolean; busy?: boolean; down?: boolean };
const here = new Map<string, Answer>(), asking = new Map<string, Promise<void>>();
const STORE = 'mujik.lineNotes', KEPT = 24;
let kept: Promise<[string, Notes][]> | undefined;
const keptNotes = () => (kept ??= AsyncStorage.getItem(STORE).then((v) => JSON.parse(v || '[]') as [string, Notes][]).catch(() => []));

function ask(key: string, lines: string[], to: string): Promise<void> {
  let p = asking.get(key);
  if (!p) {
    p = (async () => {
      const mine = (await keptNotes()).find(([k]) => k === key)?.[1];
      if (mine?.length === lines.length) { here.set(key, { notes: mine }); return; }
      const ctl = new AbortController(), done = after(45_000, () => ctl.abort());
      const once = async (): Promise<Answer> => {
        const r = await authFetch('/api/lyrics/notes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines, to }), signal: ctl.signal });
        return r.ok ? r.json() : { down: true };
      };
      try {
        let a = await once().catch((e): Answer => { if (ctl.signal.aborted) throw e; return { down: true }; });
        if (to && !a.notes && !a.off && !a.busy) { await new Promise<void>((next) => { after(2500, next); }); a = await once(); } // it often works the second time
        here.set(key, a.notes?.length === lines.length ? a : { ...a, notes: undefined });
        if (a.notes?.length === lines.length && !a.part) {
          const all: [string, Notes][] = [[key, a.notes], ...(await keptNotes()).filter(([k]) => k !== key)].slice(0, KEPT) as [string, Notes][];
          kept = Promise.resolve(all);
          await AsyncStorage.setItem(STORE, JSON.stringify(all)).catch(() => {});
        }
      } catch { here.set(key, { down: true }); } finally { done(); }
    })().finally(() => { asking.delete(key); });
    asking.set(key, p);
  }
  return p;
}
/** A short name for a text. */
const nameOf = (lines: string[]) => { let a = 5381, b = 52711; for (const ch of lines.join('\n')) { const c = ch.codePointAt(0)!; a = (a * 33) ^ c; b = (b * 31) ^ c; } return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`; };

/** One kind of notes for these lines, by line. Asked for again when the page is opened anew after a failure, and by `again`. */
function useNotes(lines: string[], to: string | null): { by: Map<string, string | Weights | null> | null; state: 'ready' | 'loading' | 'failed'; again: () => void } {
  const [, bump] = useState(0), [tries, setTries] = useState(0);
  const key = useMemo(() => (lines.length && to !== null ? `${to}|${nameOf(lines)}` : ''), [lines, to]);
  useEffect(() => {
    if (!key || to === null || here.get(key)?.notes) return;
    let live = true;
    // songs that are only skipped past are not asked about
    const cancel = after(500, () => { void ask(key, lines, to).then(() => { if (live) bump((n) => n + 1); }); });
    return () => { live = false; cancel(); if (!here.get(key)?.notes) here.delete(key); };
  }, [key, lines, to, tries]);
  const again = () => { here.delete(key); setTries((n) => n + 1); };
  const a = key ? here.get(key) : undefined, notes = a?.notes;
  const by = useMemo(() => (notes ? new Map(lines.map((l, i) => [l, notes[i]])) : null), [notes, lines]);
  return { by, state: notes ? 'ready' : a ? 'failed' : 'loading', again };
}
/**
 * `lines` as somebody wrote them (not turned into other letters). For each its heavy words, and its meaning in the chosen language.
 * `same`: the song is in that language already.
 */
export function useMeaning(lines: { text: string }[]) {
  const to = useTongue();
  const once = useMemo(() => { const all = [...new Set(lines.map((l) => l.text.replace(/\s+/g, ' ').trim().slice(0, 240)).filter(Boolean))]; return all.length <= 160 && all.join('').length <= 9000 ? all : []; }, [lines]);
  const heavy = useNotes(once, ''), told = useNotes(once, to || null);
  const weights = useMemo(() => lines.map((l) => (heavy.by?.get(l.text.replace(/\s+/g, ' ').trim()) as Weights | null | undefined) ?? usualWeights(l.text)), [lines, heavy.by]);
  const meaning = useMemo(() => (to && told.by ? lines.map((l) => (told.by!.get(l.text.replace(/\s+/g, ' ').trim()) as string | null | undefined) || '') : null), [lines, told.by, to]);
  const same = !!told.by && [...told.by.values()].every((x) => x === '');
  return { to, weights, meaning, state: !to || !once.length ? ('off' as const) : told.state, same, again: told.again };
}
