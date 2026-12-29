# Song downloads

Run the service on a host with Node 22+, yt-dlp, ffmpeg and ffprobe on PATH.
Use only sources you own or have permission to redistribute publicly. Each entry maps
the 11-character video ID used by Mujik to a trusted, single-track source URL.
Anyone with access to the endpoint can download listed files.

For local development in PowerShell, replace the example ID and URL, then run

```powershell
$env:MUJIK_SOURCES = '{"testTrack01":"https://example.org/your-recording.wav"}'
node scripts/song-downloads.mjs
```

In another terminal start Expo with

```powershell
$env:EXPO_PUBLIC_SONG_DOWNLOAD_URL = 'http://127.0.0.1:8787'
npx expo start
```

Open that song’s menu and select Download. Check Downloads after going offline.
Restart the app after changing the catalog because availability is cached per session.
Without the setting, only the existing Audius lookup runs.

For phones use a reachable HTTPS origin. The service defaults to loopback on port
8787 (HOST and PORT override this). Use a rate-limited reverse proxy with a timeout
above 120 seconds. Run separately from Vercel with restricted network access and
disk quotas. Each request converts a fresh MP3 and the service runs two jobs at once.
Keep source URLs server-side.

Run `node scripts/test-song-downloads.mjs` from the project root to verify conversion
with a local test tone on port 18787.

## Vercel deployment

The Vercel build runs scripts/export-songs.mjs after Expo export. For a small
public catalog, set MUJIK_SOURCES in the Vercel production environment to the
JSON mapping above and redeploy. Only use trusted URLs for recordings approved
for public redistribution. Each build downloads and converts the whole catalog.
The resulting MP3s are public, including on retained deployment URLs. Removing
an entry from a future build does not revoke earlier copies.

Leave EXPO_PUBLIC_SONG_DOWNLOAD_URL unset for this mode. Mujik reads
/song-files/catalog.json on its existing API origin and uses Audius for other
tracks. An empty array means no tracks are configured. A separate Node service
is only needed if you prefer on-demand conversion.
