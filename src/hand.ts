/** Hands a link or a picture to another app. (hand.web.ts: from the browser.) */
import { Platform, Share } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Picture } from './draw';

/** 'both': the picture together with the link */
export type Way = 'both' | 'copy' | 'save' | 'link';
/** What this device can do with them, the most fitting first. */
export const WAYS: Way[] = ['both', 'link'];
const sharing = Platform.OS === 'android' ? requireOptionalNativeModule('ExpoSharing') : null;
/** Whether the picture and the link can go out together. On Android this is our own addition (patches/expo-sharing), so older APKs cannot. */
export const PAIRS = Platform.OS === 'ios' || !!sharing?.takesText;
export const LINK_LABEL = PAIRS ? 'Link only' : 'Share link';

const wordsFor = (title: string, artist: string) => (artist ? `${title} · ${artist}` : title);
export async function handLink(title: string, artist: string, url: string): Promise<string> {
  const words = wordsFor(title, artist);
  await Share.share(Platform.OS === 'ios' ? { message: words, url } : { message: `${words}\n${url}` });
  return '';
}

export async function handPicture(_way: Way, p: Picture, name: string, title: string, artist: string, url: string): Promise<string> {
  const F = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const file = `${F.cacheDirectory}${name}.jpg`;
  await F.writeAsStringAsync(file, p.uri.slice(p.uri.indexOf(',') + 1), { encoding: 'base64' });
  const message = `${wordsFor(title, artist)}\n${url}`;
  if (Platform.OS === 'ios') await Share.share({ message, url: file });
  else if (sharing) await sharing.shareAsync(file, { mimeType: 'image/jpeg', dialogTitle: 'Share', text: message });
  else {
    // APKs built before the app could share files: the phone's own picture viewer can. Flag 1 lets it read the file.
    const Intents = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
    await Intents.startActivityAsync('android.intent.action.VIEW', { data: await F.getContentUriAsync(file), type: 'image/jpeg', flags: 1 });
  }
  return '';
}
