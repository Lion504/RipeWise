# Sprint 2 Deliverables & Submission Tracker

**Sprint period:** 5 November – 19 November 2026  
**Status:** Ready for Submission  

This file tracks all required Sprint 2 submission deliverables against the course requirements specified in Section 3 ("Required submission deliverables").

---

## Submission Checklist

| # | Deliverable | File / Location | Status | Description |
|---|---|---|---|---|
| **1** | Updated working application | `backend/app/`, `mobile/src/` | ✅ Complete | Multi-produce support (banana, apple, tomato), local Qwen3.5-0.8B vision pipeline with four ripeness add-ons (`models/ripeness-addons/`), and the Android app as the interface. |
| **2** | MCP server and client | `scripts/mcp_guide_server.py`, `scripts/mcp_client_demo.py` | ✅ Complete | FastMCP server exposing the app's 5 tools over stdio; async client demonstrating tool discovery and invocation. |
| **3** | Existing tools, database, and API | `backend/app/tools.py`, `backend/app/db/`, `backend/app/services/nutrition.py` | ✅ Complete | SQLite guide database (apple, banana, tomato v1), scan history querying, and live Fruityvice API integration preserved. |
| **4** | Function unit tests | `backend/tests/`, `mobile/tests/` | ✅ Complete | 298 backend pytest tests and 98 mobile Bun tests (396 total passing) on `main` after PR #21; Jenkins build #10 passed. |
| **5** | Assistant evaluation | [`docs/SPRINT_2_EVALUATION.md`](../SPRINT_2_EVALUATION.md) | ✅ Complete | 12 scenarios E-01 to E-12 (Sprint 1 reruns, MCP success and error, photo scans, apple and tomato), with an update after the model merge. |
| **6** | Updated README and setup | [`README.md`](../../README.md) | ✅ Complete | Architecture diagram, dependency setup, launch commands for the model server, MCP server/client, and test suites. |
| **7** | Updated Product Vision & Backlog | [`docs/PRODUCT_VISION.md`](../PRODUCT_VISION.md), [`docs/PRODUCT_BACKLOG.md`](../PRODUCT_BACKLOG.md) | ✅ Complete | Prioritized 10 Sprint 2 items from Jira board; removed superseded `SCRUM-14`; updated Sprint 3 candidate list. |
| **8** | Sprint 2 Backlog | [`docs/SPRINT_2_BACKLOG.md`](../SPRINT_2_BACKLOG.md) | ✅ Complete | Sprint Goal, 10 PBIs with estimates and acceptance evidence, blockers, and Scrum events. |
| **9** | Sprint 2 Review & retrospective | [`docs/SPRINT_2_REVIEW.md`](../SPRINT_2_REVIEW.md) | ✅ Complete | Completed increment review, 4Ls team retrospective (TA, TM, AI, TL), and concrete improvement plan. |
| **10** | Sprint 2 presentation | Presentation slide deck (`.pdf` / `.pptx`) | ✅ Prepared | Slides prepared for Jigsaw Review and live product demonstration. |

---

## 1 — Working Code and Data

| Component | Location | Status |
|---|---|---|
| FastAPI backend endpoints (`/api/scans`, `/api/guides/{item}`, `/api/facts/{item}`) | `backend/app/routers/` | ✅ Operational |
| Multi-item schemas (`banana`, `apple`, `tomato`) | `backend/app/schemas.py` | ✅ Operational |
| Image downscaling & EXIF normalization (`prepare_for_model`) | `backend/app/services/images.py` | ✅ Operational |
| Local vision inference engine & uncertainty extraction | `backend/app/services/inference.py` | ✅ Operational |
| SQLite database schemas & guide tables | `backend/app/db/` | ✅ Operational |
| Selection guides: Banana (v1, v2), Apple (v1), Tomato (v1) | `backend/app/db/seed/guides/` | ✅ Seeded |
| Nutrition service (Fruityvice live lookup with caching) | `backend/app/services/nutrition.py` | ✅ Operational |
| Mobile multi-item interface (Expo / React Native) | `mobile/src/ui/` | ✅ Operational |

---

## 2 — MCP Server & Client

| Component | Location | Status |
|---|---|---|
| FastMCP guide server (`ripewise-guide`) | `scripts/mcp_guide_server.py` | ✅ Exposed via stdio |
| Asynchronous MCP client runner & tool caller | `scripts/mcp_client_demo.py` | ✅ Tested end-to-end |
| MCP automated test suite (isolated temporary DB fixtures) | `backend/tests/test_mcp.py` | ✅ Passing (part of the backend suite) |

---

## 3 — Function Unit Tests

| Suite | Framework | Command | Results |
|---|---|---|---|
| Backend unit & regression tests | `pytest` via `uv` | `just test-backend` or `cd backend && uv run pytest` | **298 passed** (on `main` after PR #21) |
| Mobile API & contract tests | `bun test` | `cd mobile && bun test tests` | **98 passed** (on `main` after PR #21) |
| **Total Test Suite** | | | **396 passed (100%)** |

---

## 4 — Assistant Evaluation

Detailed in [`docs/SPRINT_2_EVALUATION.md`](../SPRINT_2_EVALUATION.md). 12 scenarios, E-01 to E-12:
- **E-01 to E-03 (Sprint 1 reruns):** banana storage guide (Partial), overripe scan history (Pass), food-safety question (Fail).
- **E-04 to E-06 (MCP):** compare two scans (Partial), scan IDs that do not exist (Pass), nutrition facts (Pass).
- **E-07 to E-12 (photo scans):** spotted banana, apple (before multi-produce), very dark photo, very blurry photo, apple, tomato.

Totals: original run (14–18 November) **5 pass, 4 partial, 3 fail**. After the model merge (PR #21, 18 November) the photo scenarios were re-run on `main`: **6 pass (E-02, E-05, E-06, E-07, E-11, E-12), 4 partial (E-01, E-04, E-09, E-10), 2 fail (E-03, E-08)**. E-09 and E-10 are Partial because the model, not a check before it, now answers dark and blurry photos as `unclear`.

**Technical summary of the add-on scan:** Step 1 names the fruit (banana, apple, tomato, none or unclear); step 2 uses that fruit's ripeness add-on for the stage; step 3 is a required `get_produce_guide` tool call, with a database lookup as fallback. After the add-ons the tool call had correct arguments 356 of 356 times on 90 test photos. Scans take about 0.5–1.2 s on the laptop. Six live scans on an Android phone were all correct.

---

## Definition of Done Checklist — Sprint 2

- [x] The **Sprint 1 baseline** still performs its selected user tasks; all Sprint 1 regressions tested and passing.
- [x] The Qwen assistant and existing tools/database functions are integrated and runnable.
- [x] The status of the external API integration (Fruityvice) is documented, tested, and supported with fallback caching.
- [x] An **MCP server** (`scripts/mcp_guide_server.py`) runs and exposes the app's 5 tools.
- [x] An **MCP client** (`scripts/mcp_client_demo.py`) connects to the server and invokes the tools as part of the assistant workflow.
- [x] The **Android app** accepts photo scans and displays real model responses; the MCP-backed workflow runs from the command line.
- [x] The updated assistant has been **evaluated end to end**, including regression, MCP success, and failure/edge cases.
- [x] **Function unit tests** for project-defined functions have been written, executed, and saved with results (298 backend, 98 mobile).
- [x] All 10 Sprint 2 PBIs meet their acceptance criteria, and failure cases are handled safely.
- [x] GitHub contains updated runnable code, setup instructions, Product Backlog, Sprint 2 Backlog, evaluation, and review evidence.

