// What appears when the app's icon is held down on an Android phone (see src/door.ts). They are set by the app rather than listed in
// the manifest: Android closes a running app before it opens a listed one, which would stop the music.
const fs = require('fs');
const path = require('path');
const { withDangerousMod, withMainActivity } = require('expo/config-plugins');

// id, name, picture (Material icons, 24 × 24)
const ITEMS = [
  ['play', 'Keep listening', 'M8,5v14l11,-7z'],
  ['search', 'Search', 'M15.5,14h-0.79l-0.28,-0.27C15.41,12.59 16,11.11 16,9.5 16,5.91 13.09,3 9.5,3S3,5.91 3,9.5 5.91,16 9.5,16c1.61,0 3.09,-0.59 4.23,-1.57l0.27,0.28v0.79l5,4.99L20.49,19l-4.99,-5zM9.5,14C7.01,14 5,11.99 5,9.5S7.01,5 9.5,5 14,7.01 14,9.5 11.99,14 9.5,14z'],
  ['liked', 'Liked songs', 'M12,21.35l-1.45,-1.32C5.4,15.36 2,12.28 2,8.5 2,5.42 4.42,3 7.5,3c1.74,0 3.41,0.81 4.5,2.09C13.09,3.81 14.76,3 16.5,3 19.58,3 22,5.42 22,8.5c0,3.78 -3.4,6.86 -8.55,11.54L12,21.35z'],
];

const picture = (d) => `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="48dp" android:height="48dp" android:viewportWidth="48" android:viewportHeight="48">
  <path android:fillColor="#2B2142" android:pathData="M24,24m-22,0a22,22 0,1 1,44 0a22,22 0,1 1,-44 0" />
  <group android:translateX="12" android:translateY="12"><path android:fillColor="#FF6B5B" android:pathData="${d}" /></group>
</vector>
`;

const CODE = `
  private fun iconShortcuts() {
    if (android.os.Build.VERSION.SDK_INT < 25 || packageManager.hasSystemFeature(android.content.pm.PackageManager.FEATURE_LEANBACK)) return
    try {
      getSystemService(android.content.pm.ShortcutManager::class.java)?.dynamicShortcuts = listOf(
${ITEMS.map(([id, name]) => `        Triple("${id}", "${name}", R.drawable.shortcut_${id})`).join(',\n')}
      ).mapIndexed { i, (id, name, icon) ->
        val open = android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse("mujik://open/" + id), this, MainActivity::class.java)
        android.content.pm.ShortcutInfo.Builder(this, id).setShortLabel(name).setRank(i)
          .setIcon(android.graphics.drawable.Icon.createWithResource(this, icon)).setIntent(open).build()
      }
    } catch (e: Exception) { } // some launchers refuse them; the app works without
  }
`;

const withPictures = (config) =>
  withDangerousMod(config, ['android', (cfg) => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/drawable');
    fs.mkdirSync(dir, { recursive: true });
    for (const [id, , d] of ITEMS) fs.writeFileSync(path.join(dir, `shortcut_${id}.xml`), picture(d));
    return cfg;
  }]);

const withCode = (config) =>
  withMainActivity(config, (cfg) => {
    const src = cfg.modResults.contents;
    if (src.includes('iconShortcuts')) return cfg;
    const called = src.replace('super.onCreate(null)', 'super.onCreate(null)\n    iconShortcuts()');
    const at = called.lastIndexOf('}');
    if (called === src || at < 0) throw new Error('withIconShortcuts: MainActivity looks different from what this plugin expects');
    cfg.modResults.contents = called.slice(0, at) + CODE + called.slice(at);
    return cfg;
  });

module.exports = (config) => withCode(withPictures(config));
