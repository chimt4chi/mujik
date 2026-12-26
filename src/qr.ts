/** A code for a phone's camera, as bars to draw: [column, row, how many squares wide]. */
import qr from 'qrcode-generator';

export function rowsOf(text: string): { size: number; bars: [number, number, number][] } {
  const code = qr(0, 'M'); // 0: as small as the text allows
  code.addData(text);
  code.make();
  const size = code.getModuleCount(), bars: [number, number, number][] = [];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!code.isDark(y, x)) continue;
    const from = x;
    while (x + 1 < size && code.isDark(y, x + 1)) x++;
    bars.push([from, y, x - from + 1]);
  }
  return { size, bars };
}
