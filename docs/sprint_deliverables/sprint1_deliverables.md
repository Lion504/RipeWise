# Sprint 1 Deliverables

Sprint period: October 22 – November 4, 2026.

This file tracks all required Sprint 1 submission deliverables against the course requirements.

---

## Submission checklist

| # | Deliverable | File / location | Status |
|---|---|---|---|
| 1 | Working code and data | `backend/`, `data/`, `notebooks/` | ✅ Done |
| 2 | README and setup | [`README.md`](../../README.md) | ✅ Done |
| 3 | Product Vision | [`docs/PRODUCT_VISION.md`](../PRODUCT_VISION.md) | ✅ Done |
| 4 | Product Backlog | [`docs/PRODUCT_BACKLOG.md`](../PRODUCT_BACKLOG.md) | ✅ Done |
| 5 | Sprint 1 Backlog | [`docs/SPRINT_1_BACKLOG.md`](../SPRINT_1_BACKLOG.md) | ✅ Done |
| 6 | Assistant Evaluation | [`docs/SPRINT_1_EVALUATION.md`](../SPRINT_1_EVALUATION.md) | ✅ Done |
| 7 | Sprint Review & Reflection | [`docs/SPRINT_1_REVIEW.md`](../SPRINT_1_REVIEW.md) | ✅ Done |

---

## 1 — Working code and data

| Component | Location | Status |
|---|---|---|
| FastAPI backend (all endpoints) | `backend/app/` | ✅ |
| LangChain tools (`get_produce_guide`, `get_scan_history`) | `backend/app/tools.py` | ✅ |
| SQLite schema and migrations | `backend/app/db/migrations/` | ✅ |
| Banana guide seed data (v1, v2) | `backend/app/db/seed/guides/` | ✅ |
| Sample scan records | `backend/app/db/seed/sample_scans.json` | ✅ |
| Fruityvice API adapter | `backend/app/routers/facts.py` | ✅ |
| Image validation | `backend/app/routers/scans.py` | ✅ |
| Ripeness evaluation script | `backend/app/eval_ripeness.py` | ✅ |
| Evaluation output log | `data/evaluation.csv` | ✅ |
| Experiment notebooks | `notebooks/` | ✅ |

---

## 2 — README and setup

[`README.md`](../../README.md) covers:

- Product description and one representative user request.
- Stack overview and architecture diagram.
- Installation, environment variables, and database setup.
- How to run the backend in mock and model mode.
- Link to the evaluation record.
- Known limitations (model reliability, mobile in progress).

---

## 3 — Product Vision

[`docs/PRODUCT_VISION.md`](../PRODUCT_VISION.md) covers:

- Target users and the problem they face.
- Value proposition and what makes RipeWise different.
- First-version scope and explicit out-of-scope boundaries.
- End-of-course scope (banana + up to two additional produce types).
- Note on how the original idea was refined during Sprint 1 planning.

---

## 4 — Product Backlog

[`docs/PRODUCT_BACKLOG.md`](../PRODUCT_BACKLOG.md) is complete and contains:

- All 28 backlog items across Sprint 1, Sprint 2, and Sprint 3.
- Each item listed with SCRUM ID, description, label, owner, and current status.
- Full backlog summary table (28 total: 14 Done, 14 To Do).
- Label legend mapping each category to its scope.

---

## 5 — Sprint 1 Backlog

[`docs/SPRINT_1_BACKLOG.md`](../SPRINT_1_BACKLOG.md) is complete and contains: sprint 1, 2, 3 items.

- Sprint Goal and sprint period (22 October – 4 November 2026).
- All 14 selected Sprint Backlog items (SCRUM-11 through SCRUM-39) with label, owner, estimate, status, and acceptance evidence.
- Summary table: 14 Done.
- Blockers and challenges: model format errors and platform setup documented, with baseline demo completed and follow-up improvements tracked for Sprint 2.
- Scrum events: Sprint Planning scope decisions, daily sync notes, and links to Sprint Review and retrospective.

---

## 6 — Assistant Evaluation

[`docs/SPRINT_1_EVALUATION.md`](../SPRINT_1_EVALUATION.md) is complete and contains:

- 7 end-to-end scenario tests (E-01 through E-07) with inputs, expected behavior, actual behavior, tool/data evidence, and pass/partial/fail result.
- Covers: normal task (E-01), database filter task (E-02), edge/failure cases (E-03, E-06, E-07), and external API (E-04).
- BananaImageBD smoke set: 20 photos, 4 ripeness classes, confusion matrix, validity and accuracy metrics.
- Evaluation summary: strengths, main failure, and next priority.

---

## 7 — Sprint Review & Reflection

[`docs/SPRINT_1_REVIEW.md`](../SPRINT_1_REVIEW.md) is complete and contains:

- Sprint Goal restatement.
- Evaluation summary: 3 pass, 2 partial, 2 fail; main failure identified.
- 4Ls retrospective from Taysa, Tamseela, Aroush and Yongzhi Wang with common themes.

---


## Definition of Done — Sprint 1

- [x] The selected user workflow (banana photo → assessment → history) can be run and demonstrated from the README instructions.
- [x] The implementation meets the acceptance criteria for the backend, tools, database, and API integration.
- [x] The assistant and its tools are meaningfully integrated: `get_produce_guide` and `get_scan_history` are called by the model; database access and filtering work for the banana workflow.
- [x] External API integration (Fruityvice) is demonstrated with a live response recorded in the evaluation.
- [x] The required assistant evaluation (at least 3 scenarios, including a database filter and an external API case) is completed and saved.
- [x] No-result and invalid-input cases are handled without invented data (`unclear`, `unsupported`, format rejection).
- [x] Code and documentation are committed to the shared repository.
- [x] No passwords, API keys, private records, or unapproved data are committed (`.env.example` has variable names only).
- [x] Product Backlog, Sprint 1 Backlog, Sprint Review, and slides are added before submission.
- [x] The team can explain and demonstrate what is complete, partial, or blocked.
