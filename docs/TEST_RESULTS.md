# Test results

Status of release 1.1.1 and what has been checked. Early model runs are in [data/evaluation.csv](../data/evaluation.csv). Model accuracy is in [MODEL_TRAINING.md](MODEL_TRAINING.md).

## Release 1.1.1 (5 December 2026)

Signed APK, package `fi.ripewise.mobile`, version 1.1.1 (build 7), arm64-v8a only, minimum API 24 (Android 7.0), target API 36, 119,101,762 bytes, signed with the same certificate as 1.0.2 and 1.1.0. Built from commit babe72b, which has the same files as release commit 788299d. Attached to the GitHub release `v1.1.1`, which is also the file the README's QR code downloads. The only change from 1.1.0 is the newer model, Hugging Face release `aca54eb` (model version 1.1.0, see [MODEL_TRAINING.md](MODEL_TRAINING.md#published-model-versions)).

- APK SHA256: `be8f60084c082b41539cd13b55f1a542d6001e5975d544616291e815722a58ae`

**Automated checks.** The local Jenkins job `RipeWise-PR-checks` (build 59) passed on commit babe72b. Locally on the same files: **413 backend tests** and **397 mobile tests** pass.

**Phone checks.** One phone: Xiaomi MI 8, Android 10.

- The released APK: checksum checked, installed over 1.1.0 keeping the downloaded model (no model update offered, because the phone already had `aca54eb`). About shows Version 1.1.1, and "Check for updates" says "You have the latest version".
- On-device AI mode: a real apple read as Apple, ripe, with two recipe ideas and the model's own suggestion; the scan details show "release aca54eb" and 28.3 s. Scrolling, press-and-hold, edge swipe back and rotation to landscape and back.
- With a development build of the same model change (pull request #45): a phone with the previous model downloaded only the 13 MB fruit-naming add-on, and its scans then showed "release aca54eb".
- The README QR link (`releases/latest/download/RipeWise.apk`), opened without signing in, downloads this APK with the same SHA-256.

**Not checked.**

- Laptop server mode with this APK (the server side was checked on a Mac with the same model in pull request #45).
- A fresh install with the first-launch model download, and the 13 MB model update with the released APK itself.
- Ripeness accuracy on phone photos beyond single test scans; accuracy was measured on held-out test photos only.
- The "Version X is available" result of "Check for updates", which needs a newer release than the installed one.
- Phones other than the MI 8, and Android versions other than 10.
- Screen-reader and TalkBack use; photo quality cases such as low light, blur and obstruction; speed, memory, battery and temperature over many scans.

**Known limits.** A suggestion written on the phone falls back to the template sentence when the model's reply names no recipe or fails another check. In landscape the result screen shows only a narrow strip between the header and the bottom buttons; it scrolls. After switching from Laptop server back to On-device AI with a server scan open, its suggestion is shown as the template sentence.

## Release 1.1.0 (5 December 2026)

Signed APK, package `fi.ripewise.mobile`, version 1.1.0 (build 6), arm64-v8a only, minimum API 24 (Android 7.0), target API 36, 119,097,758 bytes, signed with the same certificate as 1.0.2. Built from commit f8e9bd5, which has the same files as release commit 468e8ef. Attached to the GitHub release `v1.1.0`.

- APK SHA256: `7d427dc7b7c311703be465e8507f9ec0c56c4e4ea64f5468fd6e832d5f57c4f1`

**Automated checks.** The local Jenkins job `RipeWise-PR-checks` (build 51) passed on commit f8e9bd5: Python lock checks, backend formatting and lint, backend tests, mobile formatting, TypeScript, mobile tests and the Expo dependency check. Locally on the same files: **413 backend tests** and **397 mobile tests** pass.

**Phone checks.** One phone: Xiaomi MI 8, Android 10.

- The released APK: checksum checked, installed over the previous build, keeping all scans and the on-device model. Scan, History, a saved scan with its recipe idea and photo thumbnail, the recipe screen with its photo and credit line, back navigation and scrolling.
- Laptop server mode with the released APK, against the backend from the same commit and the real model on a Mac over USB: a real banana read as Turning ripe; the app fetched recipe ideas from the server and showed the server's model-written suggestion; recipe screen and History. The address and mode were set back afterwards.
- On-device AI mode, with a build from the same files: a real banana read as Turning ripe about 35 s after Analyse (including loading the model); the model's own suggestion appeared about 10 s later, inside the 20 s limit.
- With an earlier 1.1.0 build: install over 1.0.2 keeping data, the new launcher icon, Settings, Nutrition, press-and-hold, edge swipe back, and rotation to landscape and back.

**Not checked.**

- Ripeness accuracy on phone photos. Only real bananas were scanned on the phone; apples and tomatoes were not. Accuracy was measured on held-out test photos only.
- The new launcher icon, Settings, Nutrition, press-and-hold and rotation on the released APK itself (checked on an earlier 1.1.0 build only).
- A fresh install with the first-launch model download, and a model update, with this release.
- The "Version X is available" result of "Check for updates" (the repository was still private when 1.1.0 was checked).
- Phones other than the MI 8, and Android versions other than 10.
- Screen-reader and TalkBack use; photo quality cases such as low light, blur and obstruction; speed, memory, battery and temperature over many scans.

**Known limits.** A suggestion written on the phone falls back to the template sentence when the model's reply names no recipe or fails another check. In landscape the result screen shows only a narrow strip between the header and the bottom buttons; it scrolls. After switching from Laptop server back to On-device AI with a server scan open, its suggestion is shown as the template sentence.

## Release 1.0.2 (28 November 2026)

Signed APK, package `fi.ripewise.mobile`, version 1.0.2 (build 5), arm64-v8a only, minimum API 24 (Android 7.0), target API 36. Attached to the GitHub release `v1.0.2`.

- APK SHA256: `02ca72003f52bacb6c8505d3ab29df3baa2239acf6fe30713b91781fb0ac33c7`

**Automated checks.** The local Jenkins job `RipeWise-PR-checks` (build 27) passed on commit 0542d46. That commit has the same files as release commit 501c07d. The job ran Python lock checks, backend formatting and lint, **298 backend tests**, mobile formatting, TypeScript, **218 mobile tests** and the Expo dependency check.

**Phone checks.** One phone: Xiaomi MI 8, Android 10. Signed test builds were checked on the same day, before the branches were merged. The released APK was only installed over the previous build and opened. It started in "On this phone" mode with the model in place.

- Model download (813 MB): progress, pause and resume, a forced network failure followed by "Try again", and first-launch download with "Skip for now".
- Model update from an earlier release: the app stays in "On this phone", the Scan screen offers the update, and scans show the label of the model that made them.
- The mode never changed by itself while the model was missing, paused or failed. No scan could start without a model.
- A photo with no banana, apple or tomato gives "No supported fruit found".
- "Delete and download the model again" asks first. Cancel and the back key change nothing.
- After camera access was refused, the Scan screen says so on the next start.
- "Check for updates" ends in "Could not check for updates", which is expected while the repository is private.
- The Light, Dark and System settings each show the app's own look, also with the phone's night mode on.

**Not checked.**

- A real banana, apple or tomato on a phone. Every phone scan so far was of an object that is not a fruit. The phone checks show that a scan runs, not that it is right.
- Accuracy on phone photos. Accuracy was measured on held-out test photos only.
- Any scan, download or update with the released APK itself, and a fresh install (first-launch screen).
- Laptop server mode with this release.
- The "Version X is available" result of "Check for updates".
- Phones other than the MI 8, and Android versions other than 10.
- Screen-reader and TalkBack use, and physical-photo quality cases such as low light, blur and obstruction.
- Speed, memory, battery and temperature over many scans.
- The cause of an earlier intermittent failure of the "Scan deleted" check in a phone UI run. The later passing runs do not prove it is fixed.
- A clean native build from a fresh checkout. The tested build needed a regenerated Gradle wrapper JAR in the ignored `android/` folder. See [mobile setup](../mobile/README.md#run-locally).
- Store distribution, and installs on other phones from the GitHub release.
