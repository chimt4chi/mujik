import AsyncStorage from '@react-native-async-storage/async-storage';

/** What the listener told us at first launch; drives the personalised shelves on Home. */
export type Prefs = { languages: string[]; genres: string[]; artists: string[] };
const KEY = 'mujik.prefs';

export const LANGUAGES = ['Hindi', 'English', 'Punjabi', 'Tamil', 'Telugu', 'Bengali', 'Marathi', 'Kannada', 'Malayalam', 'Korean', 'Spanish', 'Japanese'];
export const GENRES = ['Pop', 'Hip-Hop', 'Rock', 'Electronic', 'Lo-fi', 'Chill', 'R&B', 'Indie', 'Jazz', 'Classical', 'Workout', 'Focus', 'Romantic', 'Party', 'Devotional', 'Sufi'];

export async function loadPrefs(): Promise<Prefs | null> {
  try {
    const v = await AsyncStorage.getItem(KEY);
    return v ? (JSON.parse(v) as Prefs) : null;
  } catch { return null; }
}
export const savePrefs = (p: Prefs) => AsyncStorage.setItem(KEY, JSON.stringify(p)).catch(() => {});

/** Home shelves to build for these tastes: a title and the search that fills it. */
export function shelvesFor(p: Prefs): { title: string; q: string }[] {
  const lang = p.languages.join(' ');
  return [
    ...p.artists.slice(0, 3).map((a) => ({ title: `Because you like ${a}`, q: `${a} best songs` })),
    ...p.genres.slice(0, 3).map((g) => ({ title: `${g} for you`, q: `${lang} ${g} songs`.trim() })),
    ...p.languages.slice(0, 2).map((l) => ({ title: `${l} hits`, q: `${l} top songs` })),
  ].slice(0, 7);
}