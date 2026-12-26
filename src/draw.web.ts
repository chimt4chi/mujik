/** Draws a card (card.ts) on a canvas of the website. */
import { CARD, CardOf } from './card';
import { isTV } from './tv';

export type Picture = { uri: string; blob?: Blob };
export const canDraw = !isTV;
type Make = (o: CardOf) => Promise<HTMLCanvasElement>;
let make: Make | null = null;
export async function drawCard(o: CardOf): Promise<Picture> {
  make ??= new Function('o', `${CARD}\nreturn mujikCard(o);`) as Make;
  const canvas = await make(o);
  // the clipboard only takes this kind
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('no picture');
  return { uri: URL.createObjectURL(blob), blob };
}
