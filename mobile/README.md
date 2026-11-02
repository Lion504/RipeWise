# RipeWise phone UI

Expo / React Native Android interface with a browser preview. The light theme uses fresh green surfaces, shared controls and flexible layouts based on the mobile design. Preview mode is enabled on first launch.

## Run locally

From the repository root:

```sh
just setup-mobile
just mobile-web
just mobile-android
```

`mobile-android` builds and installs a development app using the local Android SDK and JDK. `mobile-web` runs the same screen components in a browser; camera availability depends on browser permissions and a secure origin. Use the sample flow to review screens without taking a photo. No cloud build or account is required.

Just loads the root `.env`, including `EXPO_PUBLIC_API_URL`. Direct commands inside `mobile/` do not load the root environment: supply the public URL in your shell or enter it in Settings. Never put secrets in `EXPO_PUBLIC_` values. Settings saved on the device override the initial environment default.

## Preview and API modes

- **Preview mode:** clearly labelled sample assessments, nutrition and draft guide. A photo is never analysed in this mode. Sample history and settings persist locally, with a reset action in Settings. Deleting preview records changes only this device's sample history.
- **API mode:** requests the endpoints in [the API contract](../docs/API.md). It does not fall back to sample results when the server fails. Backend availability does not establish model readiness; a backend can return explicitly labelled mock assessments.
- **Photos:** capture and review use temporary camera images. History stores assessment fields without image data or photo paths. Real API mode sends a photo to the configured server only when the user requests analysis.

For Sprint 1, the API runs on the same local Wi-Fi network. The Android configuration allows HTTP to that user-configured server. Use HTTPS when connecting outside a trusted local network. API endpoints and model integration are separate backend work; a successful UI preview is not evidence of model inference.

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
