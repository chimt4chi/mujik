/** Hands a link or a picture to another app. (hand.web.ts: from the browser.) */
import { Platform, Share } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { Picture } from './draw';

export type Way = 'picture' | 'copy' | 'save' | 'link';
/** What this device can do with them, the most fitting first. */
export const WAYS: Way[] = ['picture', 'link'];
export const LINK_LABEL = 'Share link';

export async function handLink(title: string, artist: string, url: string): Promise<string> {
  const words = artist ? `${title} · ${artist}` : title;
  await Share.share(Platform.OS === 'ios' ? { message: words, url } : { message: `${words}\n${url}` });
  return '';
}

export async function handPicture(_way: Way, p: Picture, name: string): Promise<string> {
  const F = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  const file = `${F.cacheDirectory}${name}.jpg`;
  await F.writeAsStringAsync(file, p.uri.slice(p.uri.indexOf(',') + 1), { encoding: 'base64' });
  if (requireOptionalNativeModule('ExpoSharing')) {
    await (require('expo-sharing') as typeof import('expo-sharing')).shareAsync(file, { mimeType: 'image/jpeg', UTI: 'public.jpeg', dialogTitle: 'Share' });
  } else if (Platform.OS === 'ios') await Share.share({ url: file });
  else {
    // APKs built before the app could share files: the phone's own picture viewer can. Flag 1 lets it read the file.
    const Intents = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
    await Intents.startActivityAsync('android.intent.action.VIEW', { data: await F.getContentUriAsync(file), type: 'image/jpeg', flags: 1 });
  }
  return '';
}
