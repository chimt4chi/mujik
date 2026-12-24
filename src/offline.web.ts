/** Lets the website, and the desktop app that shows it, open without internet: see public/sw.js. */
if (!__DEV__ && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const start = () => setTimeout(() => {
    navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then((r) => {
      const used = performance.getEntriesByType('resource').map((x) => x.name).filter((u) => u.startsWith(location.origin) && !u.includes('/api/'));
      r.active?.postMessage({ keep: used });
    }).catch(() => {});
  }, 4000); // the first songs and covers go first
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
}
