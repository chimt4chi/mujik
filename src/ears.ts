/**
 * Listening on phones and TVs. (ears.web.ts: in a browser and the desktop app.)
 *
 * Words come from the phone's own recogniser. Apps installed before Mujik had a microphone get Android's speech window instead, as do
 * TVs, whose microphone is in the remote. Where there is neither, a recording is sent to the server. A tune is always a recording.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { ExpoSpeechRecognitionModuleType } from 'expo-speech-recognition/build/ExpoSpeechRecognitionModule.types';
import { authHeaders } from './auth';
import { API_BASE } from './config';
import { Clip, Ending, HUM_SECONDS, Heard, Listening, Way, inTime, levelOf, wordsOf } from './hearing';
import { openEars } from './sound';
import { isTV } from './tv';

const ANDROID = Platform.OS === 'android';
const own = isTV ? null : requireOptionalNativeModule<ExpoSpeechRecognitionModuleType>('ExpoSpeechRecognition');
/** Whether this device can listen at all, and whether to a tune too. */
export const HEARS = ANDROID || Platform.OS === 'ios';
export const HUMS = !isTV && (Platform.OS === 'ios' || !!own); // both came to Android with the same version
export const warmUp = () => {};

const NOTHING: Heard = { words: '' };
const nap = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const clipOf = (uri: string, type: string, tune: number): Clip => ({ tune, send: async (path) => {
  const F = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const r = await F.uploadAsync(`${API_BASE}${path}`, uri, { httpMethod: 'POST', uploadType: F.FileSystemUploadType.BINARY_CONTENT, headers: { 'Content-Type': type, ...authHeaders() } });
  return r.status === 200 ? JSON.parse(r.body) : { down: true };
} });

export function listen(way: Way): Listening {
  if (way.hum) return record(way);
  if (ANDROID && !own) return askWindow(way);
  if (own && own.isRecognitionAvailable()) return recognise(way, own);
  return record(way);
}

function recognise(way: Way, it: ExpoSpeechRecognitionModuleType): Listening {
  let finish!: (h: Heard) => void, over = false, words = '', error = '', sound = 0, file = '';
  const done = new Promise<Heard>((r) => { finish = r; });
  const subs: { remove: () => void }[] = [];
  let calm = () => {};
  const end = (h: Heard) => { if (over) return; over = true; calm(); subs.forEach((s) => s.remove()); void openEars(false).then(() => finish(h)); };
  void (async () => {
    const { granted } = await it.requestPermissionsAsync();
    if (!granted) return end({ words: '', trouble: 'denied' });
    if (over) return;
    await openEars(true);
    subs.push(
      it.addListener('result', (e) => { words = e.results[0]?.transcript ?? words; way.onWords(words); }),
      it.addListener('volumechange', (e) => { const l = Math.max(0, Math.min(1, (e.value + 2) / 12)); if (l > 0.3) sound += 0.1; way.onLevel(l); }),
      it.addListener('error', (e) => { error = e.error; }),
      it.addListener('audioend', (e) => { file = e.uri ?? ''; }),
      it.addListener('end', () => end({ words, sound: sound > 1.5, clip: file ? clipOf(file, 'audio/wav', sound) : undefined, trouble: words ? undefined : error === 'not-allowed' ? 'denied' : error === 'network' ? 'offline' : error === 'service-not-allowed' || error === 'language-not-supported' ? 'none' : undefined })),
    );
    calm = inTime(() => it.stop(), () => { end({ words }); it.abort(); });
    it.start({
      lang: way.lang, interimResults: true, maxAlternatives: 1, iosTaskHint: 'search', volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
      // iPhones keep what they hear, in case it turns out to be a tune; many Android recognisers stop working when asked to
      ...(ANDROID ? {} : { recordingOptions: { persist: true, outputSampleRate: 16000, outputEncoding: 'pcmFormatInt16' as const } }),
    });
  })().catch(() => end({ words: '', trouble: 'none' }));
  return { done, stop: () => { if (!over) it.stop(); }, cancel: () => { if (over) return; end(NOTHING); it.abort(); } };
}

/** Android's own window for speaking. */
function askWindow(way: Way): Listening {
  const Intents = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
  const done = Intents.startActivityAsync('android.speech.action.RECOGNIZE_SPEECH', {
    extra: { 'android.speech.extra.LANGUAGE_MODEL': 'free_form', 'android.speech.extra.LANGUAGE': way.lang, 'android.speech.extra.MAX_RESULTS': 1 },
  }).then((r): Heard => {
    const said = (r.extra as Record<string, unknown> | undefined)?.['android.speech.extra.RESULTS'];
    return { words: Array.isArray(said) ? String(said[0] ?? '') : '' };
  }, (): Heard => ({ words: '', trouble: 'none' }));
  return { done, stop: () => {}, cancel: () => {} };
}

function record(way: Way): Listening {
  let over = false, enough = false;
  const run = async (): Promise<Heard> => {
    const { AudioModule, AudioQuality, IOSOutputFormat, requestRecordingPermissionsAsync } = require('expo-audio') as typeof import('expo-audio');
    const may = await requestRecordingPermissionsAsync();
    if (!may.granted) return { words: '', trouble: ANDROID && !own ? 'update' : 'denied' };
    if (over) return NOTHING;
    await openEars(true);
    // what a hook would build for this device; 'voice_recognition' leaves out the clean-up that takes humming for noise
    const recorder = new AudioModule.AudioRecorder({
      extension: '.m4a', sampleRate: 44100, numberOfChannels: 1, bitRate: 96000, isMeteringEnabled: true,
      ...(ANDROID ? { outputFormat: 'mpeg4', audioEncoder: 'aac', audioSource: 'voice_recognition' } : { outputFormat: IOSOutputFormat.MPEG4AAC, audioQuality: AudioQuality.HIGH }),
    } as never);
    const ending = new Ending(way.hum);
    try {
      await recorder.prepareToRecordAsync();
      recorder.record({ forDuration: HUM_SECONDS + 4 });
      while (!over && !enough) {
        await nap(100);
        const level = levelOf(recorder.getStatus().metering);
        way.onLevel(level);
        if (ending.next(level)) break;
      }
    } finally { await recorder.stop().catch(() => {}); await openEars(false); }
    if (over || !recorder.uri) return NOTHING;
    const uri = recorder.uri;
    const clip = clipOf(uri, 'audio/mp4', ending.tune);
    return way.hum ? { words: '', clip, sound: clip.tune > 1 } : wordsOf(clip);
  };
  return { done: run().catch((): Heard => ({ words: '', trouble: 'none' })), stop: () => { enough = true; }, cancel: () => { over = true; } };
}
