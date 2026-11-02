# Implementation and testing status

The mobile UI and database layer have executable checks. The backend HTTP endpoints and real model integration remain unfinished; there are no model-accuracy claims.

## Local UI validation — 2 November 2026

| Check                                                                             | Observed result                                                                                                                                                    |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mobile TypeScript                                                                 | Passed                                                                                                                                                             |
| Mobile contract tests                                                             | 75 passed, 0 failed, 212 assertions: response validation, requests, multipart compatibility, timeouts, cancellation, preview persistence and API/preview isolation |
| Existing backend tests                                                            | 40 passed; backend implementation unchanged in this UI phase                                                                                                       |
| Formatting, frozen mobile install, Python locks and Expo dependency compatibility | Passed                                                                                                                                                             |
| Web and Android JavaScript exports                                                | Passed                                                                                                                                                             |
| Local Android build                                                               | Arm64 release-variant preview APK built and signed with the local debug key; minimum API 24, target API 36                                                         |
| Browser UI                                                                        | Sample assessment, history detail/deletion/empty/reset, guide, facts, settings validation and preview persistence exercised                                        |
| Local HTTP fixture                                                                | Health, 121-record pagination, manual retry, stale/unavailable facts and navigation away from pending requests exercised                                           |
| Layout                                                                            | Browser views at 320×568, 375×812, 812×375 and 768×1024 checked; no page-width overflow, scroll actions remain reachable                                           |

## Native emulator validation — 2 November 2026

The last tested APK has SHA256 `0d66515ddf76103b72a5aea37cb0b3ac3ac7dbb57c66fceb6ef2cf19778328e2`. The following checks ran on Android 16 / API 36 against a synthetic, disposable local HTTP fixture.

| Check                   | Observed result                                                                                                                                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Native API discovery    | Both flows passed: accepted JPEG upload, partial assessment, saved history/deletion, unclear/unsupported responses, manual retry, stale/unavailable nutrition, 121-record pagination, navigation away from pending requests and API/preview isolation |
| Native multipart upload | Expo File/Blob reached the fixture with a valid JPEG signature, multipart boundary and banana hint; no image body retained in the evidence                                                                                                            |
| Recovery qualifications | Three cases passed: keyboard editing/validation, leaving a held health request and returning without stale state, and an actual ten-second health timeout followed by manual retry                                                                    |
| Large system text       | Font scale 2.0 portrait sweep passed; text wraps and actions remain reachable by scrolling                                                                                                                                                            |
| Disabled system motion  | Navigation, dialogs and settings sweep passed with all three Android animation scales set to zero; this is not a frame-by-frame motion audit                                                                                                          |
| Landscape               | Actual 2400×1080 screenshots and navigation/dialog/input sweep passed; Android's standard full-screen keyboard editor was exercised                                                                                                                   |

Native testing reproduced and fixed three client bugs:

1. A camera-permission denial warning remained after permission was granted while the app stayed alive. Only that stale warning is now cleared on the granted transition.
2. The Settings keyboard covered the backend-address field. Settings now uses Android keyboard avoidance; native screenshots verify the field remains accessible.
3. Expo fetch rejected the legacy URI-object multipart part before sending a request. Native upload now uses the supported Expo File/Blob path, with missing-file, size and cancellation checks. The filesystem package was already installed transitively and is now an explicit dependency.

The emulator repeated gate passed **3/3 consecutive runs** of the corrected frozen v2 suite on the same candidate APK and inputs. Each run completed one master suite with ten nested flows; the master durations were 854.580, 865.981 and 853.288 seconds (42 minutes 53.849 seconds total; 43 minutes 50.615 seconds wall time). Earlier v1 harness failures are separate discovery evidence and are not counted.

Overall native acceptance remains **incomplete**. The physical-phone gate remains **0/3** full runs. The later icon build is now installed and its launcher icon is verified, as recorded below.

These fixture checks establish native UI/client behavior, not real FastAPI/SQLite integration through HTTP, model inference, nutrition-provider integration or banana-assessment accuracy. The emulator preview displayed an injected banana, while the captured still displayed a synthetic timestamp frame; its cause remains unproven and physical preview/capture comparison is pending. Real backend/model tests, physical-photo quality cases, screen-reader checks, production/store signing and clean native-wrapper build reproducibility remain pending.

Use `evaluation/test-cases.csv` and `data/evaluation.csv` to record results when device and model evaluation begins. Keep software checks, physical-phone tests and model accuracy measurements separate.

## Subsequent icon update

The selected larger apple-and-carrot icon was rebuilt into APK 2f855c880d814c1cde368a048200641aded47c94e8fd5c05c2c863001e4a7f12 and installed on the connected MI 8 Explorer Edition. The installed APK hash matches exactly, and the new icon is visibly present in the phone launcher. Installation used adb install -r; no app data was cleared. Only the icon asset changed from the earlier verified source. The earlier emulator 3/3 result belongs to APK 0d66515d; full acceptance has not been rerun for this icon build.
