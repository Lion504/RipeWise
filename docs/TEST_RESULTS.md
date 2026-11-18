# Implementation and testing status

Last updated: 3 November 2026.

## What runs now

- **Backend:** FastAPI with photo upload, scan history, guide and nutrition endpoints (`docs/BACKEND.md`).
- **Model:** local Qwen3.5-0.8B (Q4_K_M with its vision file) served by llama.cpp on the laptop, connected through LangChain with the `get_produce_guide` and `get_scan_history` tools.
- **External API:** Fruityvice nutrition facts with a SQLite cache.
- **Android app:** built on `feature/mobile-ui`, not yet tested together with the backend. (Resolved: tested on a phone on 18 November, see "After the model merge" below.)

## Software checks

The backend test suite runs in CI on every push. On 3 November 2026 it reported 114 passed. These tests use mock or fake models, so they check the code, not the model's answers.

## Assistant evaluation

See [SPRINT_1_EVALUATION](SPRINT_1_EVALUATION.md). On the local model, 7 scenarios gave 3 pass, 2 partial and 2 fail. The tools and backend work, but the 0.8B model often breaks the required JSON format or adds tool filters nobody asked for, and each answer takes about 16–37 seconds on CPU. On 20 labelled BananaImageBD photos only 3 answers were valid and 2 had the correct ripeness, with 7 photos hitting the 75 second limit. Photo runs are recorded in `data/evaluation.csv`.

## Not tested yet

- Physical phone to laptop test. (Done on 18 November: see "After the model merge" below.)
- Reliable accuracy per ripeness label. The 20-photo smoke set gave too few valid answers to measure it.

## Sprint 2 unit test run

Run on 18 November 2026 on `main` at commit `2cceba3`, Python 3.12.15, macOS:

```bash
just test-backend   # same as: cd backend && uv run --locked pytest
```

Result: **140 passed, 0 failed** in about 8 s. The tests use fake models and a temporary SQLite database, so they need no model server or network. They check our own code, not the quality of the model's answers; that is in [SPRINT_2_EVALUATION](SPRINT_2_EVALUATION.md).

| Test file | What it covers | Tests |
|---|---|---|
| `test_db.py`, `test_configured_database.py`, `test_storage_regressions.py` | Saving, reading and filtering scans and guides; database path settings | 36 |
| `test_tools.py` | Tool inputs, results and error messages: guide, history filters, supported produce, nutrition, compare scans | 21 |
| `test_mcp.py` | The MCP server's tools: same tools as the app, valid calls, unsupported produce, read-only database | 8 |
| `test_model.py` | The assistant gets the same tools and results through the MCP client | 1 |
| `test_inference.py` | Turning model replies into scan results | 10 |
| `test_api_*.py` | API endpoints: health, guides, facts, scans, and earlier bugs | 64 |

Examples of normal, empty and error cases:

| Function/component | Test input or condition | Expected result | Status |
|---|---|---|---|
| `get_scan_history` tool | Filter by ripeness | Only matching saved scans (`test_history_filters_match_stored_records`) | Pass |
| `get_scan_history` tool | Filter with no match | Empty result and a clear message (`test_history_reports_no_matches`) | Pass |
| `get_produce_guide` via MCP | `banana`, `ripe` | Guide points with sources (`test_mcp_get_produce_guide_banana_ripe`) | Pass |
| `get_produce_guide` via MCP | Unsupported produce | Rejected with an error (`test_mcp_rejects_unsupported_produce`) | Pass |
| `compare_scans` | Scan IDs that do not exist | `found: false` with the missing IDs (`test_compare_scans_reports_unknown_ids`) | Pass |
| `get_nutrition_facts` (Fruityvice adapter) | Mocked provider failure | Reports the values as unavailable, no crash (`test_nutrition_tool_reports_unavailable_when_provider_fails`) | Pass |
| MCP server | Missing database file | Fails without creating a database (`test_mcp_import_and_missing_database_lookup_never_create_database`) | Pass |

Not included in this run:

- **Mobile tests** (`just test-mobile`, Bun): not run for this record.
- **Open pull requests** #12 (on `feature/question-tools`), #15 and #17 add more tests. They were not on `main` at this run, so they are not counted here. #15 and #17 and later work are on `main` now (see below); #12 is not.

## After the model merge (18 November)

PR #21 (the ripeness add-ons) was merged on 18 November 2026. Results on `main` after that:

- **Backend:** 298 tests passed.
- **Mobile:** 98 tests passed.
- **Jenkins:** RipeWise-PR-checks build #10 passed on PR #21 (format, lint, tests, Expo dependency check).
- **Phone test:** done. Six live scans on an Android phone with the real model, all correct.
- **Assistant evaluation:** photo scenarios re-run on `main`; see the update in [SPRINT_2_EVALUATION](SPRINT_2_EVALUATION.md#update-after-the-model-merge-pr-21-18-november).

Items above that are now resolved: the "Android app not tested with the backend" and "physical phone to laptop test" items, and the open pull requests #15 and #17 (on `main`). Still not on `main`: the photo check and 768 px resize from #12. The 140 backend tests in the 18 November run above are an earlier count, kept as recorded.
