import { Platform } from 'react-native';

// Where the Verome API lives (music data + accounts). Resolution order: EXPO_PUBLIC_VEROME_API_URL; the site's own origin when the
// web build is deployed (Vercel serves Verome from /api/*); else the local server (`npm run verome`).
const onDeployedWeb = Platform.OS === 'web' && typeof location !== 'undefined' && !/^(localhost|127\.|\[::1\])/.test(location.hostname);
export const API_BASE = (process.env.EXPO_PUBLIC_VEROME_API_URL || (onDeployedWeb ? location.origin : 'http://localhost:8000')).replace(/\/+$/, '');