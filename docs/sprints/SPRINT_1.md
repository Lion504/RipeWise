# Sprint 1 — Banana from camera to advice

Window: course weeks 1–3. Goal: demonstrate a small end-to-end Android product with real local Qwen, a stored-data tool, SQLite, an external API integration and recorded tests. The course's event-search example is adapted to banana selection.

## Scope and status

The repository contains folder structure and planning documents only. Camera/UI, API, SQLite, mock mode, model integration, nutrition lookup, Colab experiments and tests are all implementation tasks. No Sprint 1 feature is complete. Use `docs/TEST_RESULTS.md` to record evidence once development begins.

| ID | Priority | Backlog item | Acceptance evidence |
|---|---|---|---|
| S1-01 | Must | Run Android camera and laptop API on same Wi-Fi | Phone captures a banana; upload reaches backend; address/key errors are readable |
| S1-02 | Must | Configure a small vision Qwen model | Record exact model/quantization/server/laptop; photo changes the real response; no mock fallback |
| S1-03 | Must | Select today/later and show useful advice | Plain-language recommendation, observations, unclear state and image limitations shown |
| S1-04 | Must | Persist scan history and banana guide in SQLite | Restart API and retain scans; delete works; no photos stored in database |
| S1-05 | Must | Add LangChain typed guide tool | Actual model-generated tool call invokes allowlisted SQLite lookup; save trace and returned source; no arbitrary SQL |
| S1-06 | Must | Validate Fruityvice external API | UI shows banana facts with source and live/cache state; log real success; simulate outage. If blocked, log reason and show local scan flow |
| S1-07 | Must | Run Colab model baseline | Notebook imports shared Python code; one real licensed photo response plus model/environment/timing saved; compare with laptop result |
| S1-08 | Must | Create labeled smoke set and test record | At least 20 independent examples incl non-banana/blur; labels, predictions, failures and latency recorded |
| S1-09 | Must | Reproducible README and developer notes | Another student starts mock mode, then follows real-mode instructions; dependency/config issues logged |
| S1-10 | Should | Compare 0.8B and 2B in Colab/laptop | Same images/prompt, declared precision; choose model from accuracy/latency evidence |
| S1-11 | Stretch | Demonstrate a read-only MCP client | Only if required at week-3 review or core complete; record real client/tool exchange |

## Suggested sequence

1. Week 1: agree banana labels and goal, run scaffold, collect first phone photos, set up Colab, implement guide tool.
2. Week 2: connect local vision Qwen, external API success/failure, validate storage and image inputs.
3. Week 3: run cases, fix highest-impact failures, add course trace/evidence, rehearse review.

## Review script and definition of done

- [ ] Fresh start from README with dependency installation and `.env` setup.
- [ ] Permission → capture → today/later → **real** Qwen response → history.
- [ ] Non-banana/blur response is unknown or asks for a better photo; no unjustified certainty.
- [ ] Show the SQLite guide plus an actual LangChain tool-call trace.
- [ ] Show nutrition from external API, then the visible outage/cache behavior.
- [ ] Show one executed Colab experiment and its corresponding source module/result file.
- [ ] Show recorded test table including wrong predictions, hardware and latency.
- [ ] List unfinished integrations and blockers; do not present mock as inference or stub tools as completed integrations.

No live video, fine-tuning, multi-agent architecture or on-phone inference is required for Sprint 1. A failed API or model experiment remains visible and does not turn into a fabricated success.

## Handoff

Choose the three most common observed failures for Sprint 2. Keep current working banana flow and archive baseline metrics for comparison. Reference [overall plan](../PLAN.md), [data](../DATASETS.md), [test record](../TEST_RESULTS.md).
