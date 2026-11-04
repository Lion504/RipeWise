# RipeWise phone UI

Expo / React Native Android interface with a browser preview. The light theme uses fresh green surfaces, shared controls and flexible layouts based on the mobile design. Preview mode is enabled on first launch.

## Run locally

Install the tools listed in [developer setup](../DEV.md#dependency-setup). Native Android builds were tested with JDK 21, Android SDK Platform 37, Build-Tools 37.0.0 and NDK 27.1.12297006. Set `JAVA_HOME` to JDK 21 and `ANDROID_HOME` to your SDK directory, then start an emulator or connect an authorised USB-debugging device. Browser preview does not require the Android toolchain.

From the repository root:

```sh
just setup-mobile
just mobile-web
just mobile-android
```

`mobile-android` builds and installs a development app using the local Android SDK and JDK. `mobile-web` runs the same screen components in a browser; camera availability depends on browser permissions and a secure origin. Use the sample flow to review screens without taking a photo. No cloud build or account is required.

**Clean-build evidence:** a fresh locked installation, clean Expo prebuild under Node 24 and arm64 Android release build passed on macOS without replacing the Gradle wrapper or copying prior native output. A separate attempt forcing Expo prebuild through Bun produced a wrapper that Java could not launch; use the Expo CLI through its normal Node runtime. Earlier locally repaired builds remain historical evidence; see [test status](../docs/TEST_RESULTS.md). Native Windows builds and production signing remain unverified.

Just loads the root `.env`, including `EXPO_PUBLIC_API_URL`. Direct commands inside `mobile/` do not load the root environment: supply the public URL in your shell or enter it in Settings. Never put secrets in `EXPO_PUBLIC_` values. Settings saved on the device override the initial environment default.

## Preview and API modes

- **Preview mode:** clearly labelled sample assessments, nutrition and draft guide. A photo is never analysed in this mode. Sample history and settings persist locally, with a reset action in Settings. Deleting preview records changes only this device's sample history.
- **API mode:** requests the endpoints in [the API contract](../docs/API.md). It does not fall back to sample results when the server fails. Backend availability does not establish model readiness; a backend can return explicitly labelled mock assessments.
- **Photos:** capture and review use temporary camera images. History stores assessment fields without image data or photo paths. Real API mode sends a photo to the configured server only when the user requests analysis.

The tested backend connection uses the same local Wi-Fi network. The Android plugin enables cleartext HTTP application-wide; it does not restrict HTTP to a particular host. App API requests use the address saved in Settings. Use HTTPS when connecting outside a trusted local network. Physical phone checks passed against the actual HTTP backend in explicitly labelled mock mode, with SQLite persistence and nutrition-provider recovery. Local model assessment remains unready; see [verified results and limitations](../docs/TEST_RESULTS.md).

## Checks

```sh
just test-mobile
just format-check
cd mobile
bun --bun node_modules/expo/bin/cli install --check
bun run export:android
bun run export:web
```

Contract tests use in-memory storage and mocked fetch, with no provider or model requests. The generated `android/`, web exports and APKs are ignored. This branch supplies app source and reproducible dependency locks; signing and release distribution remain separate work.
