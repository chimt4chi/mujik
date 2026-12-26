/** The sizes YouTube Music itself shows covers in. Google has these ready; others it often refuses ("too many requests"). */
const READY = [120, 226, 302, 544];
/** The same cover, about `px` dots wide. Large ones in small places hold up whatever else is loading, and fill the memory of a cheap TV. */
export const artAt = (u: string, px: number): string => {
  const w = READY.find((x) => x >= px) ?? 544;
  return u.replace(/=w\d+-h\d+/, `=w${w}-h${w}`)
    .replace(/\/hqdefault\.jpg/, px <= 260 ? '/mqdefault.jpg' : '/hqdefault.jpg')
    .replace(/\/\d+x\d+(bb)?(\.\w+)$/, (all, bb, ext) => (/mzstatic/.test(u) ? `/${px}x${px}${bb || ''}${ext}` : all));
};
