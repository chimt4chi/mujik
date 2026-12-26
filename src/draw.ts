/** Draws a card (card.ts) in the page of the YouTube player, the app's only web view. (draw.web.ts: in the website itself.) */
import { Asset } from 'expo-asset';
import { requireOptionalNativeModule } from 'expo';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { CARD, CardOf } from './card';
import { isTV } from './tv';
import { yt } from './yt';

export type Picture = { uri: string; /** on the website */ blob?: Blob };
/** The first installs of the app cannot write files, so there would be nothing to hand over. */
export const canDraw = !isTV && !!requireOptionalNativeModule('ExponentFileSystem');

let n = 0;
const waiting = new Map<number, (data: string) => void>();
yt.onCard = (c) => { waiting.get(c.card)?.(c.data ?? ''); waiting.delete(c.card); };
const ask = (js: (id: number) => string) => new Promise<string>((ok, no) => {
  const id = ++n, late = setTimeout(() => { waiting.delete(id); no(new Error('no picture came')); }, 15_000);
  waiting.set(id, (data) => { clearTimeout(late); if (data) ok(data); else no(new Error('no picture')); });
  if (!yt.run(js(id))) { clearTimeout(late); waiting.delete(id); no(new Error('no page yet')); }
});

let face: Promise<string> | null = null;
/** The font of the app's headings, for a page that knows nothing of the app's files. */
const fontFile = () => (face ??= (async () => {
  const a = await Asset.fromModule(BricolageGrotesque_800ExtraBold).downloadAsync(), F = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  return F.readAsStringAsync(a.localUri ?? a.uri, { encoding: 'base64' });
})().catch(() => { face = null; return ''; }));

export async function drawCard(o: CardOf): Promise<Picture> {
  // The page gets the font once. It may have been replaced by a new one since, so it is asked each time.
  const draw = () => ask((id) => `(function(){var say=function(d){window.ReactNativeWebView.postMessage(JSON.stringify({card:${id},data:d}));};
    if(!window.mujikFace)return say('font');${CARD}
    mujikCard(${JSON.stringify(o)}).then(function(c){say(c.toDataURL('image/jpeg',0.92));}).catch(function(){say('');});})();true;`);
  let got = await draw();
  if (got === 'font') {
    const font = await fontFile();
    await ask((id) => `(function(){var say=function(){window.mujikFace=1;window.ReactNativeWebView.postMessage('{"card":${id},"data":"ok"}');};
      if(!window.FontFace||!${font.length})return say();
      new FontFace(${JSON.stringify(o.face)},'url(data:font/ttf;base64,${font})').load().then(function(f){document.fonts.add(f);say();},say);})();true;`);
    got = await draw();
  }
  return { uri: got };
}
