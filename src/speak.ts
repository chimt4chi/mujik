/** Saying something aloud on phones and TVs. (speak.web.ts: in a browser and the desktop app.) Apps from before the voice screen cannot; the words are on the screen too. */
import { requireOptionalNativeModule } from 'expo';

const Speech = requireOptionalNativeModule('ExpoSpeech') ? (require('expo-speech') as typeof import('expo-speech')) : null;
export const SPEAKS = !!Speech;
export const readyToSpeak = () => {};
/** Resolves when it has been said, or cut off. */
export const speak = (text: string, language: string): Promise<void> => new Promise((done) => {
  if (!Speech || !text) return done();
  const late = setTimeout(done, 3000 + text.length * 110), end = () => { clearTimeout(late); done(); };
  Speech.speak(text, { language, onDone: end, onStopped: end, onError: end });
});
export const hush = (): void => { void Speech?.stop(); };
