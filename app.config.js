// Wraps app.json. The OTA update address depends on where the API is deployed, so it comes from the environment
// (EXPO_PUBLIC_VEROME_API_URL, the same address the app uses for its data) instead of being written into app.json.
const { version } = require('./version.json'); // raised by every commit

module.exports = ({ config }) => {
  const api = (process.env.EXPO_PUBLIC_VEROME_API_URL || '').replace(/\/+$/, '');
  return {
    ...config,
    version,
    // grows with every CI build, so the installed app can tell that a newer APK has been released
    android: { ...config.android, versionCode: Number(process.env.MUJIK_BUILD) || 1 },
    ios: { ...config.ios, buildNumber: process.env.MUJIK_BUILD || '1' },
    updates: { ...config.updates, ...(api ? { url: `${api}/api/ota/manifest` } : {}) },
  };
};