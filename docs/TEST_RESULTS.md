# Test results

Status of release 1.0.2 and what has been checked. Early model runs are in [data/evaluation.csv](../data/evaluation.csv). Model accuracy is in [MODEL_TRAINING.md](MODEL_TRAINING.md).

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
