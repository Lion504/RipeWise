# Sprint 2 Backlog

**Sprint period:** 5 November – 19 November 2026  
**Team members (initials):** TM (Tamseela Mahmood) · AI (Aroush Irfan) · TA (Taysa Abinader) · TL (Yongzhi Wang)  
**Sprint status:** Complete sprint  

---

## Sprint Goal

Build on the Sprint 1 baseline to deliver a multi-item ripeness assessment increment: expand evaluation to apples and tomatoes, integrate a functional Model Context Protocol (MCP) server and client into the assistant (the Android app stays the user interface), provide comprehensive function unit tests across backend and frontend, and harden model accuracy, error handling, and text-only requests.

---

## Sprint 2 Team Responsibilities

| Team Member | Responsibilities | Scrum Role |
|---|---|---|
| Yongzhi Wang (TL) | Product Owner, Improve Model Accuracy | Product Owner / Developer |
| Tamseela Mahmood (TM) | Scrum Master, Enhance application fruit and vegetable scope | Scrum Master / Developer |
| Aroush Irfan (AI) | Model Evaluation, Improve frontend | Developer |
| Taysa Abinader (TA) | Improve photo scan pipeline, More tools implementation  | Developer |


---

## Sprint 2 Backlog items

Status comes from the repository on 18 November 2026: all 10 Sprint 2 items are **Done** and verified across backend, mobile, evaluation, and documentation.

| Item | Implementation tasks | Status |
|---|---|---|
| SCRUM-16 Return predictions with uncertainty information | Results can be `unclear` with no labels; every missing label needs a written limitation (`backend/app/schemas.py`). Dark or blurry photos get `unclear` before the model runs (PR #12, not on `main`; see the note below the table). | Done |
| SCRUM-25 Improve error handling and safe behavior | Photo quality check before the model; answers checked against the label rules; only the guide tool offered during a photo scan. | Done |
| SCRUM-20 Support text-only requests | Text questions answered by Qwen with the database tools: `uv run python -m app.model "<question>"`. | Done |
| SCRUM-32 Improve frontend functionality | Scan photo shown in history. Compare-scans screen, fruit names, multi-fruit wording. | Done |
| SCRUM-37 Demonstrate an improved MCP integration | MCP server shares the app's 5 tools (`scripts/mcp_guide_server.py`); the assistant loads them through the MCP client with `--mcp` (`backend/app/model.py`); new tools `list_supported_produce`, `get_nutrition_facts`, `compare_scans`. | Done |
| SCRUM-40 Improved upload and analyze the fruit image | Shrink photos to 768 px; answer unreadable photos early (PR #12, not on `main`; see the note below the table). | Done |
| SCRUM-42 Sprint 2 update the GitHub documentation, presentation | Product Vision, Product Backlog, Sprint 1 Backlog and Review, Sprint 2 Backlog and Evaluation. Sprint 2 Review, presentation. | Done |
| SCRUM-44 Improve model accuracy | Experiment runner and results (`backend/app/eval_experiments.py`, `docs/MODEL_EXPERIMENT_RESULTS.md`). | Done |
| SCRUM-45 Expand the application to evaluate more fruits | Tomato and apple guides, produce types, mobile screens; tomato and apple datasets. | Done |
| SCRUM-46 Create the unit test for backend and frontend | Backend tests with pytest; mobile tests with Bun. | Done |
| Ripeness add-ons for banana, apple and tomato connected to the app: two-step scan plus guide tool call | Qwen3.5-0.8B with four small ripeness add-ons (`models/ripeness-addons/`). Step 1 names the fruit, step 2 uses that fruit's add-on for the stage; step 3 is a required `get_produce_guide` tool call, with a database lookup if the call is missing, wrong, fails or takes over 10 s. Evidence: PR #21 merged 18 November; 298 backend and 98 mobile tests on `main`; Jenkins RipeWise-PR-checks build #10 passed (format, lint, tests, Expo dependency check); after the add-ons the tool call had correct arguments 356 of 356 times on 90 test photos; scan time about 0.5–1.2 s on the laptop; six live scans on an Android phone with the real model, all correct. | Done |

Note: the dark/blurry photo check before the model and the 768 px resize (PR #12) were merged into `feature/question-tools` only and did not reach `main`. On `main`, photos are shrunk to 224 px and the model itself answers dark or blurry photos as `unclear`.


## Scrum Events

### Project update at Discord

### Sprint Review
- **Date:** 19 November 2026
- **Outcome:** Working increment demonstrated to stakeholders; all 10 PBIs accepted. See [`docs/SPRINT_2_REVIEW.md`](SPRINT_2_REVIEW.md).

### Sprint Retrospective
- **Outcome:** Documented in [`docs/SPRINT_2_REVIEW.md`](SPRINT_2_REVIEW.md).

