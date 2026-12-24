import { loadDoc, localDoc, saveDoc } from './persist';

/** What the listener told us at first launch; drives the personalised shelves on Home. */
export type Prefs = { languages: string[]; genres: string[]; artists: string[] };

export const LANGUAGES = ['Hindi', 'English', 'Punjabi', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada', 'Malayalam', 'Korean', 'Spanish', 'Japanese'];
export const GENRES = ['Pop', 'Hip-Hop', 'Rock', 'Electronic', 'Lo-fi', 'Chill', 'R&B', 'Indie', 'Jazz', 'Classical', 'Workout', 'Focus', 'Romantic', 'Party', 'Devotional', 'Sufi'];

export const loadPrefs = (): Promise<Prefs | null> => loadDoc<Prefs>('prefs');
/** Shows this device's copy at once, and the account's when it turns out to be another one. */
export async function showPrefs(show: (p: Prefs | null) => void): Promise<void> {
  const here = await localDoc<Prefs>('prefs');
  if (here) show(here);
  const there = await loadPrefs();
  if (JSON.stringify(there) !== JSON.stringify(here) || !here) show(there);
}
export const savePrefs = (p: Prefs) => saveDoc('prefs', p);

/** Home shelves to build for these tastes: a title and the search that fills it. */
export function shelvesFor(p: Prefs): { title: string; q: string }[] {
  const lang = p.languages.join(' ');
  return [
    ...p.artists.slice(0, 3).map((a) => ({ title: `Because you like ${a}`, q: `${a} best songs` })),
    ...p.genres.slice(0, 3).map((g) => ({ title: `${g} for you`, q: `${lang} ${g} songs`.trim() })),
    ...p.languages.slice(0, 2).map((l) => ({ title: `${l} hits`, q: `${l} top songs` })),
  ].slice(0, 7);
}