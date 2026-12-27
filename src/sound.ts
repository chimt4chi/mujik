/** How the app shares the sound with others. The player decides that all the time; while the microphone is open its wishes wait. */
import { Platform } from 'react-native';
import { setAudioModeAsync } from 'expo-audio';

type With = 'mixWithOthers' | 'doNotMix';
let wanted: With = 'mixWithOthers', ears = false;
const apply = () => setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: ears ? 'doNotMix' : wanted, ...(ears ? { allowsRecording: true } : {}) }).catch(() => {});
export const shareSound = (how: With): void => { wanted = how; if (!ears) void apply(); };
/** iPhones record only while this is on; nothing else needs it. */
export const openEars = async (on: boolean): Promise<void> => { if (Platform.OS === 'ios' && ears !== on) { ears = on; await apply(); } };
