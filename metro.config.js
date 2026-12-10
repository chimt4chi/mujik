// Learn more: https://docs.expo.dev/guides/customizing-metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Dev only: serve /api/yt (normally the Vercel function in api/yt.ts) from the Expo dev server,
// so keyless YouTube search works with `expo start --web` before deploying.
const prev = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) => {
  const base = prev ? prev(middleware, server) : middleware;
  return (req, res, next) => {
    if (!req.url || !req.url.startsWith('/api/yt')) return base(req, res, next);
    const q = (new URL(req.url, 'http://localhost').searchParams.get('q') || '').trim().slice(0, 200);
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (!q) return send(400, { error: 'missing q' });
    import('./src/ytSearch.ts') // Node 22.18+ strips the TypeScript types itself
      .then((m) => m.searchVideos(q))
      .then((videos) => send(200, { videos }))
      .catch((e) => send(502, { error: String((e && e.message) || e) }));
  };
};

module.exports = config;
