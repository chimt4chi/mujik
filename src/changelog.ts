/** Reads CHANGELOG.md, which every release on GitHub carries as its text. */
const number = (v: string) => v.split('.').reduce((n, part) => n * 1000 + (Number(part) || 0), 0);

/** Whether version `a` came after `b`. */
export const isAfter = (a: string, b: string) => number(a) > number(b);

/** What changed after version `since`, newest first. Anything that is not a line under a version number is left out. */
export function newsSince(text: string, since: string): string[] {
  const news: string[] = [];
  let wanted = false;
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('#')) {
      const version = /^## (\d+\.\d+\.\d+)\s*$/.exec(line)?.[1];
      wanted = !!version && (!since || number(version) > number(since));
    } else if (wanted && line.startsWith('- ')) news.push(line.slice(2).trim());
  }
  return news;
}
