# Implementation and testing status

The mobile UI and database layer have executable checks. Automated native UI suites passed on the emulator and phone; remaining verification is listed below. The backend HTTP endpoints and real model integration remain unfinished; there are no model-accuracy claims.

## Current Android candidate — 2 November 2026

Package `fi.ripewise.mobile`, version 0.1.0, arm64-v8a, minimum API 24 / target API 36. The release variant is signed with the local debug key for local review, not store distribution.

- APK SHA256: `dd9ea5b21121e56a08cb581adb5c58ab3fe9587dff4d378d2c902748fad34e87`
- Size: **35,042,316 bytes**
- Incremental native build: **successful in 8 seconds**; recorded source inputs remained unchanged during the build.
- Includes the apple-and-carrot icon, history-pagination retry correction and Android reset-dialog tap correction.

Native results belong to this exact APK and frozen test inputs. Earlier builds are recorded separately below.

| Target                                      | Current verified result                                                                                                                                           |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android 16 / API 36 emulator                | **3/3 consecutive complete runs** of frozen suite V6; one JUnit master with twelve nested flows per run                                                           |
| MI 8 Explorer Edition / Android 10 / API 29 | **3/3 consecutive complete fresh runs** on the unchanged APK and frozen phone inputs; twelve nested flows per master. Focused physical qualifications also passed |

Both bounded native UI gates passed, with qualifications and unresolved limits below. Fresh phone master durations were 1352.492, 1246.587 and 1321.925 seconds (65m21.004s total; 66m13.102s runner wall time). Phone setup uses an explicit MIUI entry adapter; the target-specific suite is not claimed byte-identical to the emulator suite.

The earlier phone invocation passed once in 1329.515 seconds, then failed the core05 “Scan deleted” assertion. It remains separate and is not counted in the fresh streak. An unchanged targeted repeat later passed three iterations/nine deletions in 273.465 seconds. The intermittent tap's root cause is unproven and no corrective source change is claimed. Fresh successful runs do not erase this earlier failure.

## Verified native behavior

The complete emulator suite uses an explicitly synthetic, disposable local HTTP fixture. It covers Preview/API isolation, sample assessment and guide navigation, history/deletion/empty-state persistence, Settings validation, Facts, camera capture/review/retake, denied-permission recovery, background permission grant, multipart upload, partial/unclear/unsupported assessments, cancellation, manual recovery and pagination. V6 adds the focused-address reset-dialog regression to the existing pagination coverage. No automatic retries are credited as new passing runs.

Current-build physical qualifications passed:

- Settings address editing and validation with the software keyboard; the input remains visible and usable.
- Leaving a held health request and returning without a stale result or permanently busy control; an explicit new check recovers.
- A real ten-second health-client timeout followed by manual retry. This is not a ninety-second scan/model deadline test.
- Permission denial followed by a background grant and resume in the same process, with no stale denial warning.
- System font scale 2.0 portrait, actual landscape and disabled system-animation sweeps. Representative screenshots show usable inputs, dialog content and actions; the focused-input reset dialog dismisses successfully. Landscape uses Android's standard full-screen input editor where applicable.

These qualifications do not establish comprehensive accessibility or frame-by-frame motion compliance. Camera actions and accepted image transport do not establish scene fidelity or assessment quality.

## Bugs reproduced and corrected

1. A camera-permission denial warning remained after permission was granted while the app stayed alive. Only that stale warning is cleared on the granted transition.
2. The Settings keyboard covered the backend-address field. Settings now uses Android keyboard avoidance.
3. Expo fetch rejected a legacy URI-object multipart part before sending the request. Native upload now uses the supported Expo File/Blob path, with missing-file, size and cancellation checks. A synthetic fixture accepted the JPEG multipart upload; no image body is retained in the receipt evidence.
4. After a nonretryable history-page error, a separate **Load more** action still repeated the request. The action is hidden while any page error is present, and nonretryable calls are guarded. The error panel alone offers **Try again** when permitted. Loaded records remain visible; deliberate navigation away and back restores a normal load. Both nonretryable HTTP 500 and retryable HTTP 503 recovery paths were exercised.
5. On the physical Android 10 phone, focusing the backend address, hiding the keyboard and opening Reset sample history caused the first **Cancel** tap to be consumed. Opening the dialog without first focusing the input dismissed on one tap. The reset modal's ScrollView now sets `keyboardShouldPersistTaps="handled"`; the current candidate passed the regression and physical layout qualifications.

## Software checks and earlier evidence

| Check                                        | Scope and observed result                                                                                                                                            |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile contract tests                        | **75 passed, 0 failed, 212 assertions** on the final source, rerun after the dialog correction                                                                       |
| Backend tests                                | **40 passed** in prior checks; backend implementation unchanged during this UI phase                                                                                 |
| Latest TypeScript and mobile formatting      | Passed on the final source after the dialog correction; diff whitespace check passed                                                                                 |
| Earlier repository/tooling checks            | Formatting, frozen Bun install, Python locks, Expo dependency compatibility and web/Android JavaScript exports passed before the dialog correction                   |
| Browser UI and focused pagination regression | Prior verified sample/history/settings/facts/guide flows and 121-record fixture retry/cancellation checks; corrected web export built before the final dialog change |

Historical APK scopes are retained without transferring their acceptance to the current build:

- `01f401d9`: pagination correction included; emulator **3/3** passed under V5 with eleven nested flows. Physical testing then exposed the reset-dialog defect. This is historical evidence, not current phone acceptance.
- `0d66515d`: earlier UI/banana-icon build; emulator **3/3** and earlier recovery/layout qualifications passed.
- `2f855c88`: apple-and-carrot icon update; installed hash and phone launcher icon verified. Full suites were not rerun for that icon-only build.

Both targets were returned to Preview mode for local review; the phone was verified with three sample records and Scan home. Final installed APK hashes were rechecked; original phone display/animation settings and the emulator handwriting setting were restored.

## Remaining verification

- Retain and investigate the earlier unexplained intermittent deletion tap. The successful fresh gates establish bounded UI acceptance, not general stability or a causal fix for that failure.
- Verify real scene fidelity by comparing phone camera preview and captured images. The current candidate’s phone preview and captured still are both almost black; the physical scene/lens position is not confirmed, and the cause remains unresolved. A well-lit stationary subject is needed for a recognizable comparison. The earlier emulator preview/captured-still mismatch is also not a quality pass.
- Exercise physical-photo quality cases and TalkBack/screen-reader use.
- Integrate and test the real HTTP backend, SQLite persistence through the API, model inference and nutrition provider. Synthetic fixture transport does not establish any of these or banana-assessment accuracy. Measure accuracy separately.
- Establish clean native-build reproducibility. The successful incremental build uses a regenerated Gradle 9.4.1 wrapper JAR in the ignored native directory; see [Android setup](../mobile/README.md#run-locally).
- Configure production/store signing and release distribution. Local APKs use the debug key.

Follow the [evaluation evidence guidance](../evaluation/README.md) and use [data/evaluation.csv](../data/evaluation.csv) for model results. Keep software checks, native UI acceptance and model accuracy measurements separate.
