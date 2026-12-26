/* Lets Mujik open without internet, so downloaded songs can be played. Online, the newest version always comes first. */
const PAGE = 'mujik-page', FILES = 'mujik-files';
const fixed = (url) => /^\/(_expo\/static|assets)\//.test(url.pathname); // their names change with their contents
const known = (url) => fixed(url) || /^\/[\w-]+\.(png|ico|webmanifest)$/.test(url.pathname);
const isPage = (r) => (r.headers.get('content-type') || '').includes('text/html');

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function keepPage(answer) {
  const html = await answer.clone().text();
  await (await caches.open(PAGE)).put('/', answer);
  // programs of earlier versions are no longer needed
  const files = await caches.open(FILES);
  for (const r of await files.keys()) {
    const { pathname } = new URL(r.url);
    if (pathname.startsWith('/_expo/static/') && /\/(entry|index)-/.test(pathname) && !html.includes(pathname)) await files.delete(r);
  }
}
async function keepFile(request) {
  const files = await caches.open(FILES), had = await files.match(request);
  if (had) return had;
  const answer = await fetch(request);
  if (answer.ok && !isPage(answer)) await files.put(request, answer.clone()).catch(() => {});
  return answer;
}

self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || /^\/(api|song)\//.test(url.pathname)) return;
  if (request.mode === 'navigate') {
    const online = fetch(request);
    e.waitUntil(online.then((r) => (r.ok && isPage(r) ? keepPage(r.clone()) : null)).catch(() => {}));
    e.respondWith((async () => {
      const kept = () => caches.match('/', { cacheName: PAGE });
      // a connection that hardly works counts as none, if there is something to show instead
      const slow = new Promise((done) => setTimeout(done, 5000)).then(kept);
      try { return (await Promise.race([online, slow])) || (await online); } catch (err) { const page = await kept(); if (page) return page; throw err; }
    })());
  } else if (fixed(url)) e.respondWith(keepFile(request));
  else if (known(url)) e.respondWith(fetch(request).then((r) => { if (r.ok && !isPage(r)) { const copy = r.clone(); void caches.open(FILES).then((c) => c.put(request, copy)); } return r; }).catch(async (err) => { const had = await caches.match(request); if (had) return had; throw err; }));
});

// The first visit loads everything before this helper runs: the page tells what it used.
self.addEventListener('message', (e) => {
  if (!e.data || !Array.isArray(e.data.keep)) return;
  e.waitUntil((async () => {
    const page = await fetch('/').catch(() => null);
    if (page && page.ok && isPage(page)) await keepPage(page);
    for (const u of e.data.keep) { const url = new URL(u, self.location.origin); if (url.origin === self.location.origin && known(url)) await keepFile(url.href).catch(() => {}); }
  })());
});
