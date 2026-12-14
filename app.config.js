// Wraps app.json. The OTA update address depends on where the API is deployed, so it comes from the environment
// (EXPO_PUBLIC_VEROME_API_URL, the same address the app uses for its data) instead of being written into app.json.
module.exports = ({ config }) => {
  const api = (process.env.EXPO_PUBLIC_VEROME_API_URL || '').replace(/\/+$/, '');
  return {
    ...config,
    updates: { ...config.updates, ...(api ? { url: `${api}/api/ota/manifest` } : {}) },
  };
};