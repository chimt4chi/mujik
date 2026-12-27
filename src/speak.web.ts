/** Saying something aloud in a browser and in the desktop app. (speak.ts: on phones and TVs.) */
const S = typeof window === 'undefined' ? undefined : window.speechSynthesis;
export const SPEAKS = !!S;
/** Called from a press: Safari speaks only after one. It also makes browsers load their voices. */
export const readyToSpeak = (): void => { if (S) { S.getVoices(); if (/Safari\//.test(navigator.userAgent) && !/Chrome\//.test(navigator.userAgent)) S.speak(new SpeechSynthesisUtterance('')); } };
/** Resolves when it has been said, or cut off. Without a voice for the language it stays silent rather than read it out wrongly. */
export const speak = (text: string, language: string): Promise<void> => new Promise((done) => {
  const main = language.slice(0, 2).toLowerCase(), all = S?.getVoices() ?? [], fit = all.filter((v) => v.lang.slice(0, 2).toLowerCase() === main);
  if (!S || !text || (all.length && !fit.length)) return done();
  const say = new SpeechSynthesisUtterance(text), late = setTimeout(done, 3000 + text.length * 110), end = () => { clearTimeout(late); done(); };
  say.lang = language;
  say.voice = fit.find((v) => v.lang.replace('_', '-') === language && /natural|google/i.test(v.name)) ?? fit.find((v) => v.lang.replace('_', '-') === language) ?? fit[0] ?? null;
  say.onend = end; say.onerror = end;
  S.cancel();
  S.speak(say);
});
export const hush = (): void => { S?.cancel(); };
