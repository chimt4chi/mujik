# Mobile app, accounts and updates

Everything runs through GitHub, Vercel and a database. No Expo account or EAS is used.

| Piece | Where | Notes |
| --- | --- | --- |
| Web app + API | Vercel | `api/[...path].js` is the Verome API: music data, accounts and the update endpoint. |
| Database | Turso (SQLite, hosted) | Users, sessions and each listener's playlists, liked songs, history, taste and queue. |
| Android app (`.apk`) | GitHub Actions | **Build Android app** workflow. |
| Windows and Linux apps | GitHub Actions | **Build desktop apps** workflow, into the `desktop` release. |
| iPhone app (`.ipa`) | GitHub Actions | **Build iPhone app** workflow, into the `ios` release. |
| Over-the-air updates | GitHub Actions + the `ota` branch | **OTA update** workflow, served by `/api/ota/manifest`. |

## Accounts

Sign in with an email address or a phone number. Nothing is verified; the account is created the first time. Every
account starts with the shared password `123456` until the owner changes it in the dashboard. Each listener's data is stored
separately in the database, with a copy kept on the device so the app opens offline.

## The owner's dashboard

`/admin` on the website, with the admin password: who is connected and what plays, blocking, signing out and passwords, settings, server load,
bug reports and downloads. A browser stays signed in for 30 days. To choose that password the first time, or when it is forgotten, run
`node scripts/admin.mjs` on the computer that has the owner's key (`~/.mujik/bugs-key.json`, the one for `npm run bugs`). No Mujik
account can open the dashboard, because accounts share a password.

## One-time setup

1. **Database.** Create a free Turso database and give Vercel its address and token, then redeploy:

   ```bash
   turso db create mujik
   turso db show mujik --url        # -> TURSO_DATABASE_URL  (libsql://...)
   turso db tokens create mujik     # -> TURSO_AUTH_TOKEN
   ```

   Locally nothing is needed: without `TURSO_DATABASE_URL` the API uses a SQLite file at `verome-api/data/mujik.db`.

2. **One GitHub setting.** Repository > Settings > Secrets and variables > Actions > **Variables** > New repository variable:
   `VEROME_API_URL` = your deployed site, starting with `https://` and without a trailing slash, e.g. `https://mujik.vercel.app`.
   The phone app has no "own website" to call, so this is baked into it. It is also where the app looks for updates.

3. **Let workflows write the `ota` branch.** Repository > Settings > Actions > General > Workflow permissions >
   **Read and write permissions**. (The OTA workflow also asks for this itself; some organisations override it.)

4. **Release signing key (once, before the first public build).** Create the key on your own machine and keep the file somewhere
   safe: if it is lost or changes, installed apps can no longer be updated by a new build.

   ```bash
   keytool -genkeypair -v -keystore mujik-release.keystore -alias mujik -keyalg RSA -keysize 2048 -validity 10000
   base64 -w0 mujik-release.keystore        # on Windows PowerShell: [Convert]::ToBase64String([IO.File]::ReadAllBytes("mujik-release.keystore"))
   ```

   Add four repository **secrets** (Settings > Secrets and variables > Actions > Secrets): `MUJIK_KEYSTORE_BASE64` (the base64 text),
   `MUJIK_KEYSTORE_PASSWORD`, `MUJIK_KEY_ALIAS` (`mujik` above) and `MUJIK_KEY_PASSWORD`. Never commit the keystore. Without these
   secrets the build still works but signs with the debug key and prints a warning.

5. **First install.** The APK builds by itself when native things change on main (or run it: Actions tab > **Build Android app** > Run workflow). When it finishes, download the `.apk` from the repository's **Releases** section (also in the run's
   Artifacts) and install it on the phone. The Android package is
   `com.chimt4chi.mujik` (see `app.json`).

6. **Voice search.** Understanding what is said uses free models at Vercel's AI Gateway and needs no key: the project's own token does
   (Vercel > Settings > Security > *Secure Backend Access with OIDC Federation*, on by default). Without it the app still follows
   plain commands and looks up what was said.
   Recognising a **hummed tune** needs an [ACRCloud](https://console.acrcloud.com) account: create an *Audio & Video Recognition*
   project with the *ACRCloud Music* bucket and the engine *Audio Fingerprinting & Cover Song (Humming) Identification*, give Vercel
   its host, access key and access secret as `ACRCLOUD_HOST`, `ACRCLOUD_ACCESS_KEY` and `ACRCLOUD_ACCESS_SECRET`, then redeploy.
   The Hum button appears by itself.

## Everyday use

- **Ship a change to phones:** merge to `main`. The **OTA update** workflow builds the JavaScript and assets, publishes them to the
  `ota` branch, and installed apps download the update the next time they start (it takes effect on the launch after that).
  The update endpoint reads the branch through GitHub's CDN, so it can take a few minutes to show up.
- **New install, or after a native change** (a new native package, an Expo SDK upgrade): raise `runtimeVersion` in `app.json` and run
  **Build Android app**. An update is only given to apps with the same `runtimeVersion`, so an older install is never sent code it can't run.
  Updates for older versions stay on the `ota` branch until you build and publish a new version.
- **Check an update was published:** open `https://<your site>/api/ota/manifest?platform=android&runtime-version=1.1.0`
  (use the current `runtimeVersion`). It answers with an update description, or "no update" if nothing is published.

- **Version number:** `version.json`, raised by one with every commit by the hook in `.githooks` (`npm install` turns it on). The app,
  the website, the APK and the Windows installer all show it. To start a new series, edit the file by hand, e.g. `1.2.0`.

## Things to know

- With the signing secrets set (step 4) the APK carries your release key, so later builds install over earlier ones and it can go to the
  Play Store. An app first installed from a debug-signed build must be uninstalled before a release-signed one can replace it.
- Updates are not code-signed. Whoever controls the Vercel project or the `ota` branch controls what the app runs, so keep both private to you.

## Windows and Linux

`desktop/` is a small window around the website, so most changes reach it by deploying the site. The `desktop` release always holds the
newest `Mujik-Setup.exe`, `Mujik.AppImage` and `Mujik.deb`; the newest app release carries copies.

- The Windows app and the AppImage look there for a newer version when they start and every six hours, and install it when they are closed.
  The `.deb` does not update itself. Windows apps from before 1.1.65 cannot either: they show a notice with a download.
- The icon comes from `desktop/build/icon.ico` (all sizes Windows asks for). `scripts/make-icons.ps1` makes every icon of every platform.

## iPhone and iPad

- **Without an Apple account:** open the website in Safari, Share, **Add to Home Screen**. It gets its icon and opens without the browser's bars.
- **The app:** the workflow builds an unsigned `.ipa` and opens the app on a simulated iPhone as a check (the screenshots are attached to the
  run). Apple only allows signed apps on an iPhone: with a free account a tool such as Sideloadly signs it for 7 days at a time; TestFlight
  and the App Store need the paid Apple Developer Program.
- Installed apps get the same over-the-air updates as Android ones.
- iOS pauses web players in the background, so music may stop when the phone is locked. This has not been tried on a real iPhone.

## On a TV

The same APK runs on Android TV and Google TV, 32-bit ones included, and shows up on the TV's home screen. Install it from Releases with a USB stick, a "send files to TV" app, or `adb install`.

- `src/tv.ts` decides whether this is a TV, `src/TVApp.tsx` holds the TV pages, `src/tvfocus.tsx` the remote control, and `plugins/withTV.js` the launcher entry, banner and landscape.
- TV browsers get the same pages on the website. To see them on a computer, add `?tv=1` to the address and use the arrow keys, Enter and Esc (`?tv=0` goes back).
- Keep the TV pages cheap: no gradients or animations, small covers, and read the player through `useTv(...)` rather than `useStore()`, which changes twice a second.

## Keyboard shortcuts

One list for the website, the desktop app, phones, tablets and TVs: `src/shortcuts.ts`. Press `?` in the app to see it. On Android,
`plugins/withKeys.js` passes the keys of a connected keyboard and a TV remote's colour buttons to it, so they need a new APK; an
over-the-air update alone does not add them.

## Lyrics translation

Lyrics are translated, and their weightiest words picked, by an AI model. It needs one of these, set up by the owner:

- **A Gemini key** (asked first): create one at [Google AI Studio](https://aistudio.google.com/apikey), add it in Vercel → the project →
  Settings → Environment Variables as `GEMINI_API_KEY`, then redeploy.
- **Vercel's AI gateway**, whose free models only answer once the Vercel account has a credit card on file. Voice search asks the same models.

`node scripts/lyrics.mjs Hindi` tries it on the live site and says what is wrong. Without either, lyrics show as they are, and a short list
in `src/meaning.ts` decides which words stand out.
