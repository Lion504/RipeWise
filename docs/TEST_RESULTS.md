# Implementation and testing status

The mobile UI, HTTP API and SQLite storage have executable checks and physical phone integration evidence. Local model assessment is not ready: real phone requests returned invalid model output, and direct banana tests exposed visible recognition errors. Software, native UI and assessment-quality results are separate below.

## Physical phone and real backend integration — 3 November 2026

The mobile branch was merged with the backend implementation. Mobile build inputs remained unchanged, so this phase used the same installed APK identified below. The Android phone connected over local Wi-Fi to the actual FastAPI backend and a dedicated SQLite database; these checks did not use the synthetic HTTP fixture.

- Two consecutive mock-mode rounds passed camera capture/upload, explicitly labelled mock results, actual stored guide navigation, history, relaunch/persistence, cancellation of deletion, and deletion followed by a missing-record response. An actual backend restart preserved stored history.
- Fruityvice live nutrition and subsequent SQLite cache reads passed. Controlled provider failure exposed stale cached nutrition and unavailable nutrition when no cached row remained; restoring the cache and provider environment allowed explicit manual recovery. These are nutrition-provider results, not model results.
- An actual held backend health request was cancelled by leaving the screen before the ten-second client deadline; explicit manual checking recovered after the same backend process resumed. This qualifies health cancellation, not cancellation of a scan POST. The nutrition source link opened Fruityvice JSON in Chrome. Stopping the actual backend also produced a visible connection error; after restart, one explicit **Try again** recovered to a healthy backend labelled Mock.
- Backend tests: **117 passed**. Fresh merged mobile checks: **75 passed, 212 assertions**, with TypeScript, dependency-lock and formatting checks passing.

Local Qwen model serving was tested separately from mock mode. Real phone model requests returned **502**, with no scan saved. Final-turn tool schemas previously kept the model template in tool-call mode; the final call now omits tool definitions and explicitly sets `tool_choice="none"`. This removes that template conflict but does not establish valid model output: the subsequent phone attempt emitted repetitive malformed JSON and exhausted its 2,048-token output limit. Its 3,412-token prompt plus output fit within the 8,192-token context, with no input truncation reported.

Four original banana images were also sent directly through the actual API before and after that structural change. Valid stored responses increased from two to three of four; the remaining response omitted required limitations and was rejected without saving. Successful HTTP responses did not establish recognition quality: green peel was described as yellow/ripe, and black/brown overripe peel was described as green/unripe. This small diagnostic set is not an accuracy measurement. One separate plain-vision probe of the same green image identified a banana and dominant green peel but also named purple/yellow and called it ripe. That probe did not use the assessment tools/schema or create a stored scan; it establishes neither assessment acceptance nor a root cause.

The 3 November review state used API mode with the actual backend explicitly in **mock** mode and one intentionally retained Mock/Demo history record. The original three Preview records remained unchanged. This was a functional mock demonstration, not a ready real-assessment demo.

No physical banana was available. The current phone camera preview and captured still show a recognizable Mac mini scene; this resolves the earlier almost-black scene observation below without establishing banana assessment quality. Model weights and machine-specific serving configuration are local testing assets and are not part of the repository.

## Teammate model evaluation — 2–3 November 2026

The separate assistant and photo evaluation used local Qwen3.5-0.8B Q4_K_M with its matching vision component on a Windows CPU laptop. See [Sprint 1 evaluation](SPRINT_1_EVALUATION.md) and the original records in [data/evaluation.csv](../data/evaluation.csv). Seven scenarios were reported as three passes, two partial results and two failures. Of 20 original BananaImageBD photos, three responses were valid and two had the correct ripeness; ten responses were invalid and seven hit the 75-second model deadline. This small smoke set does not establish reliable accuracy per label. The text assistant is a separate CLI; photo evaluation calls the backend inference service.

That branch's earlier automated backend suite reported 114 passing tests. The later phone integration source, including final-turn regressions, reported 117 as recorded above. These historical results do not establish acceptance of a new combined build or Windows native Android tooling.

## Historical Android candidate — 2 November 2026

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

At the end of the earlier native-only phase, both targets were returned to Preview mode for local review; the phone was verified with three sample records and Scan home. The later integration handoff state is described above. Final installed APK hashes were rechecked; original phone display/animation settings and the emulator handwriting setting were restored.

## Remaining verification

- Retain and investigate the earlier unexplained intermittent deletion tap. The successful fresh gates establish bounded UI acceptance, not general stability or a causal fix for that failure.
- Assess banana-photo quality with physical banana subjects. The earlier almost-black phone observation was superseded by the recognizable Mac mini preview/capture described above; the emulator preview/captured-still mismatch is not a quality pass.
- Exercise physical-photo quality cases and TalkBack/screen-reader use.
- Establish valid and visually correct local model assessments, then measure accuracy separately. The real HTTP/SQLite and nutrition-provider checks above do not establish banana-assessment accuracy.
- Qualify native Windows builds and additional architectures separately. The fresh macOS arm64 build described below passed without a wrapper repair; see [Android setup](../mobile/README.md#run-locally).
- Configure production/store signing and release distribution. Local APKs use the debug key.

Follow the [evaluation evidence guidance](../evaluation/README.md) and use [data/evaluation.csv](../data/evaluation.csv) for model results. Keep software checks, native UI acceptance and model accuracy measurements separate.

## Fresh macOS clean-build verification — 4 November 2026

A fresh locked dependency installation and clean Expo prebuild under Node 24 produced an arm64 release APK without copying prior native output or repairing the Gradle wrapper. The wrapper matched the original Expo template bytes. The build completed in 2 minutes 27 seconds (430 tasks). A separate forced-Bun prebuild attempt produced a Java-unlaunchable wrapper; that failure remains separate from the successful canonical Node run.

- APK SHA256: `32910470f71e3d992610602ea5abfb2deb52d38f300011df6da715e8ba2233c8`
- Size: **35,042,348 bytes**; package `fi.ripewise.mobile`, version 0.1.0 / code 1, target API 36, local debug signature.

The installed APK hash was confirmed on an Android API 36 emulator and a physical MI 8 running Android 10 / API 29. Focused camera/upload, history, guide and deletion flows passed against the actual LAN backend in explicitly labelled Mock/Demo mode. On the physical phone, the created record remained readable in History after the app was relaunched; its deletion returned 204, a subsequent lookup returned 404, and the dedicated test database contained no remaining scan rows. This establishes the tested mock integration, not model inference or banana-assessment accuracy. Earlier forced-Bun build and viewport-assertion failures remain distinct from these successful stages.

The earlier three-run physical-phone and emulator acceptance above belongs to the historical `dd9ea5b2…` APK and is not transferred to this artifact. Native Windows execution was not tested, and no Windows CI job was added. Additional architectures and production signing are not established by these checks. Real model assessment remains unready as described above.
