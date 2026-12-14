// Signs the release APK with a real key when one is provided through the environment (CI secrets), otherwise keeps the debug key
// so local builds keep working. Variables: MUJIK_KEYSTORE_PATH, MUJIK_KEYSTORE_PASSWORD, MUJIK_KEY_ALIAS, MUJIK_KEY_PASSWORD.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = (config) =>
  withAppBuildGradle(config, (cfg) => {
    let g = cfg.modResults.contents;
    if (g.includes('MUJIK_KEYSTORE_PATH')) return cfg; // already patched
    g = g.replace(
      /signingConfigs\s*\{\s*debug\s*\{/,
      `signingConfigs {
        release {
            if (System.getenv('MUJIK_KEYSTORE_PATH')) {
                storeFile file(System.getenv('MUJIK_KEYSTORE_PATH'))
                storePassword System.getenv('MUJIK_KEYSTORE_PASSWORD')
                keyAlias System.getenv('MUJIK_KEY_ALIAS')
                keyPassword System.getenv('MUJIK_KEY_PASSWORD')
            }
        }
        debug {`,
    );
    g = g.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/,
      `$1signingConfig System.getenv('MUJIK_KEYSTORE_PATH') ? signingConfigs.release : signingConfigs.debug`,
    );
    cfg.modResults.contents = g;
    return cfg;
  });
