# Sprint 2 Deliverables & Submission Tracker

**Sprint period:** 5 November – 19 November 2026  
**Status:** Ready for Submission  

This file tracks all required Sprint 2 submission deliverables against the course requirements specified in Section 3 ("Required submission deliverables").

---

## Submission Checklist

| # | Deliverable | File / Location | Status | Description |
|---|---|---|---|---|
| **1** | Updated working application | `backend/app/`, `mobile/src/`, `app.py` | ✅ Complete | Multi-produce support (banana, apple, tomato), local Qwen vision pipeline, and integrated interfaces. |
| **2** | MCP server and client | `scripts/mcp_guide_server.py`, `scripts/mcp_client_demo.py` | ✅ Complete | FastMCP server exposing `get_produce_guide` over stdio; async client demonstrating tool discovery and invocation. |
| **3** | Existing tools, database, and API | `backend/app/tools.py`, `backend/app/db/`, `backend/app/services/nutrition.py` | ✅ Complete | SQLite guide database (apple, banana, tomato v1), scan history querying, and live Fruityvice API integration preserved. |
| **4** | Function unit tests | `backend/tests/`, `mobile/tests/` | ✅ Complete | 146 backend pytest tests and 86 mobile Bun tests (232 total passing). |
| **5** | Assistant evaluation | [`docs/SPRINT_2_EVALUATION.md`](../SPRINT_2_EVALUATION.md) | ✅ Complete | 8 end-to-end scenarios (regressions, MCP success/error, Streamlit, multi-fruit) and BananaImageBD benchmark comparison. |
| **6** | Updated README and setup | [`README.md`](../../README.md) | ✅ Complete | Architecture diagram, dependency setup, launch commands for MCP server/client, Streamlit, and test suites. |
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
| MCP automated test suite (isolated temporary DB fixtures) | `backend/tests/test_mcp.py` | ✅ 3/3 tests passing |

---

## 3 — Function Unit Tests

| Suite | Framework | Command | Results |
|---|---|---|---|
| Backend unit & regression tests | `pytest` via `uv` | `just test-backend` or `cd backend && uv run pytest` | **146 passed** in 3.42s |
| Mobile API & contract tests | `bun test` | `cd mobile && bun test tests` | **86 passed** in 2.01s |
| **Total Test Suite** | | | **232 passed (100%)** |

---

## 4 — Assistant Evaluation

Detailed in [`docs/SPRINT_2_EVALUATION.md`](../SPRINT_2_EVALUATION.md):
- **E-01 (Regression):** Banana storage guide query — **Pass**
- **E-02 (Regression):** Overripe scan history query — **Pass**
- **E-03 (Regression):** Corrupted / non-food image handling — **Pass**
- **E-04 (MCP Success):** Banana selection lookup via MCP client/server — **Pass**
- **E-05 (MCP Failure/Edge):** Unsupported produce query (`dragonfruit`) — **Pass**
- **E-06 (Streamlit GUI):** End-to-end banana scan via web UI — **Pass**
- **E-07 (Multi-fruit):** Apple ripeness assessment & USDA guide — **Pass**
- **E-08 (Multi-fruit):** Tomato ripeness assessment & USDA 6-stage guide — **Pass**

---

## Definition of Done Checklist — Sprint 2

- [x] The **Sprint 1 baseline** still performs its selected user tasks; all Sprint 1 regressions tested and passing.
- [x] The Qwen assistant and existing tools/database functions are integrated and runnable.
- [x] The status of the external API integration (Fruityvice) is documented, tested, and supported with fallback caching.
- [x] An **MCP server** (`scripts/mcp_guide_server.py`) runs and exposes the project-relevant `get_produce_guide` tool.
- [x] An **MCP client** (`scripts/mcp_client_demo.py`) connects to the server and invokes the tool as part of the assistant workflow.
- [x] The **GUI** / web interaction accepts user requests and displays real assistant responses, including an MCP-backed workflow.
- [x] The updated assistant has been **evaluated end to end**, including regression, MCP success, and failure/edge cases.
- [x] **Function unit tests** for project-defined functions have been written, executed, and saved with results (146 backend, 86 mobile).
- [x] All 10 Sprint 2 PBIs meet their acceptance criteria, and failure cases are handled safely.
- [x] GitHub contains updated runnable code, setup instructions, Product Backlog, Sprint 2 Backlog, evaluation, and review evidence.

