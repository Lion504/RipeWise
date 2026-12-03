# RipeWise phone UI

Expo / React Native Android interface with a browser preview. Light and dark themes (Settings → Appearance: Light, Dark or System) with fresh green surfaces, glass controls and flexible layouts based on the version 2 design. The app opens in Preview mode. It switches to On-device AI by itself only when the download started on the first-launch screen finishes; otherwise the mode is chosen in Settings.

## Run locally

Install the tools listed in [developer setup](../DEV.md#dependency-setup). Native Android builds were tested with JDK 21, Android SDK Platform 37, Build-Tools 37.0.0 and NDK 27.1.12297006. Set `JAVA_HOME` to JDK 21 and `ANDROID_HOME` to your SDK directory, then start an emulator or connect an authorised USB-debugging device. Browser preview does not require the Android toolchain.

From the repository root:

```sh
just setup-mobile
just mobile-web
just mobile-android
```

`mobile-android` builds and installs a development app using the local Android SDK and JDK. `mobile-web` runs the same screen components in a browser; camera availability depends on browser permissions and a secure origin. Use the sample flow to review screens without taking a photo. No cloud build or account is required.

**Known native-build limitation:** the tested APK required regenerating the Gradle 9.4.1 wrapper JAR in the ignored `android/` directory. That local repair is not included in this repository. A clean checkout and native generation/build without the repair have not yet been verified; see [test status](../docs/TEST_RESULTS.md). The command above is the development entry point, not a claim of clean native-build reproducibility.

Just loads the root `.env`, including `EXPO_PUBLIC_API_URL`. Direct commands inside `mobile/` do not load the root environment: supply the public URL in your shell or enter it in Settings. Never put secrets in `EXPO_PUBLIC_` values. Settings saved on the device override the initial environment default.

## Modes

- **On-device AI:** downloads the ripeness model once (813 MB) from Hugging Face, then assesses photos on the phone with no server and no network. The Scan screen shows when the model is missing, downloading, paused, failed or has an update waiting.
- **Preview mode:** clearly labelled sample assessments, nutrition and draft guide. A photo is never analysed in this mode. Sample history and settings persist locally, with a reset action in Settings. Deleting preview records changes only this device's sample history.
- **Laptop server:** requests the endpoints in [the API contract](../docs/API.md). It does not fall back to sample results when the server fails. Backend availability does not establish model readiness; a backend can return explicitly labelled mock assessments.
- **Recipe ideas:** after a result, the ideas list depends on the mode. Laptop server mode asks the backend's `/api/v1/recipes` and shows its short suggestion and food-safety note; if the server does not answer in about 8 seconds, answers badly or has no match, the app shows the bundled sample ideas, marked "Sample suggestions". On this phone mode searches the recipes bundled in the app (a copy of `data/recipes/`, up to three for the fruit and stage), shows the cards at once, and has the on-device model write the one-sentence suggestion from them with the backend's prompt. The model's text is cleaned and checked (it must name a shown recipe, no recipe from another stage or fruit, no food-safety verdict, at most 240 characters); otherwise, if the model is not loaded, a scan starts or it takes longer than 20 seconds, a plain template sentence is shown. Sample mode shows the bundled sample ideas, marked "Sample suggestions".
- **Photos:** capture and review use temporary camera images. History stores assessment fields without image data or photo paths. Laptop server mode sends a photo to the configured server only when the user requests analysis.
- **Check for updates:** Settings → Check for updates asks GitHub for the latest release when you tap it, and opens the release page in the browser if a newer version exists. The request carries no account or device details (GitHub sees the phone's IP address, as with any web request), and the app does not install anything. While the repository is private, GitHub answers "not found" and the row reports "Could not check for updates".

The tested backend connection uses the same local Wi-Fi network. The Android plugin enables cleartext HTTP application-wide; it does not restrict HTTP to a particular host. App API requests use the address saved in Settings. Use HTTPS when connecting outside a trusted local network. Physical phone checks passed against the actual HTTP backend in explicitly labelled mock mode, with SQLite persistence and nutrition-provider recovery. Laptop server mode with the local model was last checked on 3 November, when its assessments were not yet ready; see [verified results and limitations](../docs/TEST_RESULTS.md).

## Checks

```sh
just test-mobile
just format-check
cd mobile
bun --bun node_modules/expo/bin/cli install --check
bun run export:android
bun run export:web
```

Contract tests use in-memory storage and mocked fetch, with no provider or model requests. The generated `android/`, web exports and APKs are ignored. Release builds are signed with a local keystore that is kept outside the repository (`plugins/withReleaseSigning.js`). A Gradle task with "release" in its name stops when no signing key is configured, unless `RIPEWISE_ALLOW_DEBUG_SIGNING=1` is set, which signs with the debug key instead. Released APKs are on the repository's releases page, which opens only for people with access while the repository is private.
