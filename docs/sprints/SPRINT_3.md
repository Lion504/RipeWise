# Sprint 3 — Course release and measured extensions

Window: course weeks 6–8. Goal: deliver a reproducible, evaluated Android demonstration and explain what the evidence supports.

## Entry condition

Banana workflow is stable; earlier gaps are prioritized over new features. Core code and evaluation data have a reproducible baseline. Additional species are explicitly scoped.

| ID | Priority | Backlog item | Acceptance evidence |
|---|---|---|---|
| S3-01 | Must | Final evaluation on untouched test set | Per-produce/per-class metrics, abstentions, incorrect recommendations, p50/p95 latency, model/device versions |
| S3-02 | Must | Input/security and privacy checks | Invalid/oversized photos, malformed model JSON, text-in-image instructions, wrong key, no raw-photo logs, delete-history behavior |
| S3-03 | Must | Usability session with novice buyers | 3–5 classmates complete scan and interpret advice; record confusion/errors; fix key problems |
| S3-04 | Must | Reproducible delivery | Lockfiles, example config, README, DEV notes, executed notebook/results, known issues, short demo instructions |
| S3-05 | Must | Prepare examination narrative | Explain architecture, useful course concepts, measured model limits, API blocker handling, licenses and remaining work |
| S3-06 | Should | Third produce pilot | Proposed tomato; independent guide/labels/test set; keep unsupported types explicit |
| S3-07 | Should | Installable development APK | Build and install on actual target Android phone; document dev HTTP behavior and required laptop service |
| S3-08 | Stretch | Fine-tuning / compact classifier | Only with sufficient labels and baseline need; train in Colab; compare to unchanged holdout; ship only if improvement is real |
| S3-09 | Stretch | Two-agent experiment | Visual assessor + guide checker on bounded cases; compare quality, added calls and latency; remove if no benefit |
| S3-10 | Stretch | Phone-only 0.8B feasibility | Time-box two sessions; verify actual vision model/runtime, measure peak memory, cold/warm latency, thermal behavior and 20-scan stability |

## Phone-only decision gate

The first deliverable remains laptop-backed. For the optional prototype, record phone model/RAM/Android, exact quantized model + vision components, runtime commit and model download size. A successful text-generation demo does not meet the vision goal. Use an Expo native/development build for native inference and move required guidance/history to on-device SQLite if proceeding.

Proceed only if one real banana image works offline and repeated scans fit the agreed response-time budget without instability. Record a failed experiment as a useful result. A small image classifier and deterministic guidance is an acceptable alternate research conclusion; do not compromise the finished laptop demo to force a large model onto the phone.

## Examination definition of done

- [ ] A classmate can reproduce startup from README.
- [ ] Demonstrate successful scan, uncertainty, wrong input, and service failure cases.
- [ ] Show real course integrations and clearly distinguish experiments from app features.
- [ ] Explain Colab experiment → reusable Python → laptop serving workflow with saved evidence.
- [ ] Show licensed-data manifest and test split rationale.
- [ ] State actual model performance, not a fabricated "freshness percentage".
- [ ] Deliver final backlog with incomplete and stretch tasks still unchecked where appropriate.

Reference [overall plan](../PLAN.md), [Sprint 2](SPRINT_2.md), [data](../DATASETS.md), [test record](../TEST_RESULTS.md).
