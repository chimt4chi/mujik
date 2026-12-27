// Makes the one APK also an Android TV app: an entry with a banner on the TV's home screen, no touchscreen needed, and landscape
// (phones stay portrait). Nothing here changes how the app behaves on a phone.
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod, withMainActivity } = require('expo/config-plugins');

const LEANBACK = 'android.intent.category.LEANBACK_LAUNCHER';
const OPTIONAL = ['android.software.leanback', 'android.hardware.touchscreen', 'android.hardware.screen.portrait', 'android.hardware.faketouch', 'android.hardware.microphone'];

const withManifest = (config) =>
  withAndroidManifest(config, (cfg) => {
    const { manifest } = cfg.modResults;
    const features = (manifest['uses-feature'] ||= []);
    for (const name of OPTIONAL) {
      if (!features.some((f) => f.$['android:name'] === name)) features.push({ $: { 'android:name': name, 'android:required': 'false' } });
    }
    AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults).$['android:banner'] = '@drawable/tv_banner';
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(cfg.modResults);
    const launcher = activity['intent-filter'].find((f) => f.category?.some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER'));
    if (!launcher.category.some((c) => c.$['android:name'] === LEANBACK)) launcher.category.push({ $: { 'android:name': LEANBACK } });
    return cfg;
  });

const withBanner = (config) =>
  withDangerousMod(config, ['android', (cfg) => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/drawable-xhdpi');
    fs.mkdirSync(dir, { recursive: true });
    fs.copyFileSync(path.join(cfg.modRequest.projectRoot, 'assets/tv-banner.png'), path.join(dir, 'tv_banner.png'));
    return cfg;
  }]);

const withLandscape = (config) =>
  withMainActivity(config, (cfg) => {
    const src = cfg.modResults.contents;
    if (src.includes('SCREEN_ORIENTATION_LANDSCAPE')) return cfg; // not FEATURE_LEANBACK: other plugins write that here too
    const out = src.replace('super.onCreate(null)', `if (packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_LEANBACK)) {
      requestedOrientation = android.content.pm.ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
    }
    super.onCreate(null)`);
    if (out === src) throw new Error('withTV: MainActivity.onCreate looks different from what this plugin expects');
    cfg.modResults.contents = out;
    return cfg;
  });

module.exports = (config) => withLandscape(withBanner(withManifest(config)));
