# Evaluation evidence

Follow the [evaluation method](../docs/DATASETS.md#evaluation-method). Keep software checks, physical-phone tests and model accuracy results separate; passing mock tests does not validate fruit assessment. Approved summaries belong in [TEST_RESULTS](../docs/TEST_RESULTS.md).

## Folder & File Guide

### Sprint 3 Evaluation Artifacts (3 December 2026)
- `photos/` — 30 labelled single-fruit test photos (10 banana, 10 apple, 10 tomato) used for the Sprint 3 Laptop vs. Phone benchmark.
- [`labelled_photos.csv`](labelled_photos.csv) — Ground-truth labels (`filename, produce, expected_ripeness, notes`) for the 30 Sprint 3 test photos.
- [`rag_eval_queries.json`](rag_eval_queries.json) — 12 golden queries across all 3 fruits and ripeness stages used to evaluate Sprint 3 RAG recipe retrieval (`Hit@3` & `MRR`).
- `results/` — Sprint 3 evaluation outputs and reports (raw results ignored on `main`, committed on `evaluation` / `documentation`):
  - [`FINAL_EVALUATION_REPORT.md`](results/FINAL_EVALUATION_REPORT.md) — Concluding Sprint 3 evaluation report.
  - [`EVALUATION_SECURITY_REPORT.md`](results/EVALUATION_SECURITY_REPORT.md) — Sprint 3 security, SQLi, and prompt-injection report.
  - [`laptop_30_results.csv`](results/laptop_30_results.csv) & [`laptop_30_summary.json`](results/laptop_30_summary.json) — 30-photo Laptop (`MODEL_MODE=model`) predictions and confusion matrix.
  - [`phone_30_results.csv`](results/phone_30_results.csv) — 30-photo on-phone offline predictions and timings.
  - [`eval_suite_report.json`](results/eval_suite_report.json) — Live functional, SQLi, OOD, and prompt-injection run output.
  - [`rag_eval_report.json`](results/rag_eval_report.json) & [`recipes.json`](results/recipes.json) — Sprint 3 RAG Top-3 retrieval and live Qwen recipe generation outputs.

### Earlier Sprints
- `traces/` — Sprint 1 and Sprint 2 text/photo evaluation traces (`traces/sprint2/`).
