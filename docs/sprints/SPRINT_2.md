# Sprint 2 — Reliable guidance and reusable tools

Window: course weeks 4–5. Goal: improve measured banana results, add comparison, and use MCP/RAG where they help. Preserve the working Sprint 1 flow.

## Entry condition

Sprint 1 core works with real Qwen on a phone, or its unresolved blockers are explicitly carried forward ahead of new features. Baseline data and test evidence exist; no claims of completed model accuracy based on mock tests.

| ID | Priority | Backlog item | Acceptance evidence |
|---|---|---|---|
| S2-01 | Must | Fix leading baseline failures | Compare before/after on fixed held-out images; document tradeoffs and new errors |
| S2-02 | Must | Two-photo banana comparison | Buyer scans A/B and selects today/later; app explains preference or says insufficient evidence; no ranking from invented confidence |
| S2-03 | Must | Expose guide lookup through local MCP | Typed read-only server tool and LangChain client call work; schema and failure tests; same guide business logic as API |
| S2-04 | Must | Add small sourced guidance retrieval | Curated selection/storage passages with URL/date; retrieval results visible; compare answer grounding against simple lookup |
| S2-05 | Must | Improve dataset/evaluation process | Own-phone pilot grows toward 300 images; grouped splits, label review and held-out tests; no augmented-frame leakage |
| S2-06 | Must | Expand evaluation beyond happy paths | Low light, multiple fruit, bruising, non-fruit, unavailable model/API; macro F1/abstention/latency and errors recorded |
| S2-07 | Should | Pilot one extra produce type | Proposed apple; species-specific guide and labels; separate results and explicit unsupported state |
| S2-08 | Should | Harden useful UX | Loading/cancel/retry, readable text, saved settings if needed; no upload before deliberate scan |
| S2-09 | Stretch | Camera preview with last result overlay | Manual snapshot or throttled capture; no new frame while inference is in flight; measured responsiveness |

## RAG scope

Start with a handful of trusted passages. SQLite text search or an in-memory retriever may be sufficient; add embeddings only if comparison shows retrieval improvement. Image recognition still comes from the vision model. Retrieved text informs selection/storage explanations and cites sources; it does not establish whether a photographed fruit is safe.

Do not add an autonomous agent to decide whether every photo needs analysis. Keep the critical camera path predictable. Tool calls are allowlisted, with timeouts and bounded inputs.

## Review definition of done

- [ ] Demo real banana flow and explain comparison of two candidates for a chosen use.
- [ ] Show actual MCP client/server exchange and returned guide source.
- [ ] Show retrieval evidence and source-backed answer, including an unsupported/no-source case.
- [ ] Publish baseline versus new metrics on the same data; disclose any regression.
- [ ] Show optional second produce separately; do not call banana performance general produce performance.
- [ ] Repeat README startup and offline external-API failure checks.

## Handoff

Freeze the API shape and core feature set for final testing. Select **at most one** major stretch experiment for Sprint 3 (fine-tuning, multi-agent comparison, or on-device model), depending on remaining time. Reference [overall plan](../PLAN.md), [Sprint 1](SPRINT_1.md), [test record](../TEST_RESULTS.md).
