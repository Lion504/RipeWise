# RipeWise phone UI

Expo / React Native app for Android, with a browser preview. Screens: camera capture with a square crop, the result with a stage scale, a 7-day history with compare, nutrition facts, settings, and light and dark themes.

## Run locally

Install the tools in [DEV.md](../DEV.md#dependency-setup). Native Android builds were tested with JDK 21, Android SDK Platform 37, Build-Tools 37.0.0 and NDK 27.1.12297006. Set `JAVA_HOME` to JDK 21 and `ANDROID_HOME` to your SDK. Browser preview needs no Android tools.

```sh
just setup-mobile
just mobile-web       # browser preview
just mobile-android   # build and install the development app
```

Commands inside `mobile/` do not load the root `.env`, so enter `EXPO_PUBLIC_API_URL` in Settings or your shell. Never put secrets in `EXPO_PUBLIC_` values. Contract tests (`just test-mobile`) use in-memory storage and mocked fetch.

## Modes

| Mode | Value | What it does |
| --- | --- | --- |
| On-device AI | `phone` | Downloads the ripeness model once (813 MB) from Hugging Face, then assesses photos on the phone with no network. The Scan screen shows missing, downloading, paused, failed or update-waiting states. |
| Laptop server | `api` | Calls the [API contract](../docs/API.md) endpoints. It does not fall back to sample results on failure. A reachable backend can still return labelled mock assessments. |
| Preview | `preview` | Labelled sample assessments, nutrition and guide. Photos are never analysed. Sample history and settings stay on the device. |

The first-launch mode comes from `EXPO_PUBLIC_DEFAULT_MODE` (`preview`, `api` or `phone`; default `preview`). Saved settings win. The app switches to On-device AI by itself only when the first-launch download finishes.

- **Recipe ideas:** Laptop server mode asks [`/api/v1/recipes`](../docs/API.md#recipe-suggestions) and shows the bundled sample ideas, marked "Sample suggestions", if the server gives no good answer within 8 seconds. On-device AI searches a bundled copy of `data/recipes/` and has the phone's model write the suggestion; after 20 seconds, or if the text fails the same checks as the backend's, a template sentence is shown. Preview shows the sample ideas.
- **Photos:** camera images are temporary. History keeps assessment fields only. Laptop server mode sends a photo only when the user asks for analysis.
- **Updates:** Settings → Check for updates asks GitHub for the latest release on tap. It sends no account or device details and installs nothing.
- **Network:** the Android build allows cleartext HTTP to reach the laptop on the local network. Use HTTPS outside a trusted network.
- Verified results and limits: [TEST_RESULTS](../docs/TEST_RESULTS.md).

## Android build and release

- From `mobile/`: `bun run export:android` writes `dist/android`; `bun run export:web` writes `dist/web`.
- Release builds need a keystore kept outside the repository, configured in `~/.ripewise-release/credentials.properties` or `RIPEWISE_*` Gradle properties (see `plugins/withReleaseSigning.js`). Without it, a release task stops unless `RIPEWISE_ALLOW_DEBUG_SIGNING=1` is set, which signs with the debug key.
- Release APK (arm64 only, as every release so far): from `mobile/` run `bunx expo prebuild --platform android`, then in `android/` run `./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a`. Without the flag the APK holds four CPU types and is about 215 MB instead of about 119 MB. The on-device model needs a 64-bit ARM phone anyway (`src/onPhone/support.ts`).
- Publish: create the GitHub release as a draft and upload three files: `RipeWise-X.Y.Z.apk`, `RipeWise-X.Y.Z.apk.sha256`, and a byte-identical copy named exactly `RipeWise.apk` (the README QR code points at `releases/latest/download/RipeWise.apk`; check the copy's SHA-256). Then publish it as a normal release, never a pre-release, and check that `curl -sIL -o /dev/null -w '%{http_code} %{url_effective}\n' https://github.com/Lion504/RipeWise/releases/latest/download/RipeWise.apk` ends in `200` on the new tag. A release without `RipeWise.apk` makes the README QR code lead to a "Not Found" page.
- The generated `android/` folder, exports and APKs are git-ignored.
