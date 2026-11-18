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
| Taysa Abinader (TA) | Improve photo scan pipeline   | Developer |


---

## Sprint 2 Backlog items

Status comes from the repository on 18 November 2026: **Done** means merged into `main` with evidence; **In progress** means the work exists but is not on `main` yet or its evidence is incomplete. Owners are the Jira assignees from the [Product Backlog](PRODUCT_BACKLOG.md); the evidence column names who opened the pull request when that differs. Estimates come from Jira.

| Item | Implementation tasks | Owner(s) | Estimate | Status | Acceptance evidence |
|---|---|---|---|---|---|
| SCRUM-16 Return predictions with uncertainty information | Results can be `unclear` with no labels; every missing label needs a written limitation (`backend/app/schemas.py`). Dark or blurry photos get `unclear` before the model runs (PR #12). | AI | – | In progress | E-09, E-10 pass (work in PR #12 by TA). No confidence score yet. E-07 run 1 gave a "too blurry" limitation on an assessed result. |
| SCRUM-25 Improve error handling and safe behavior | Photo quality check before the model; answers checked against the label rules; only the guide tool offered during a photo scan (PR #12). | TM | – | In progress | PR #12 (by TA) is merged into `feature/question-tools`, not `main`. E-09, E-10 pass. E-03 regressed (food-safety verdict). E-08: an apple is saved as a banana. |
| SCRUM-20 Support text-only requests | Text questions answered by Qwen with the database tools: `uv run python -m app.model "<question>"` (PR #8). | TM | – | In progress | PR #8 by TA. E-01 partial, E-02 pass, E-03 fail. Works from the command line only; the Android app has no text-question screen or API endpoint. |
| SCRUM-32 Improve frontend functionality | Scan photo shown in history (PR #11). Compare-scans screen, fruit names, multi-fruit wording (PR #17). | TL | – | In progress | PR #11 (by TL) merged. PR #17 (by AI) open. |
| SCRUM-37 Demonstrate an improved MCP integration | MCP server shares the app's 5 tools (`scripts/mcp_guide_server.py`); the assistant loads them through the MCP client with `--mcp` (`backend/app/model.py`); new tools `list_supported_produce`, `get_nutrition_facts`, `compare_scans` (PR #8). | TM | – | Done | PR #8 by TA, on `main`. E-04 partial (added "more mature"), E-05 pass, E-06 pass. Unit tests in `backend/tests/test_mcp.py`. |
| SCRUM-40 Improved upload and analyze the fruit image | Shrink photos to 768 px; answer unreadable photos early (PR #12). | TL | – | In progress | PR #12 (by TA) not on `main`. E-07 fail: wrong ripeness once, then 2 time-outs at 75 s. |
| SCRUM-42 Sprint 2 update the GitHub documentation, presentation | Product Vision, Product Backlog, Sprint 1 Backlog and Review, Sprint 2 Backlog and Evaluation (PR #14, #16). Sprint 2 Review, presentation. | TA | – | In progress | Docs by TM, TL, AI and TA, on the `documentation` branch, not on `main`. `SPRINT_2_REVIEW.md` still empty. |
| SCRUM-44 Improve model accuracy | Experiment runner and results (`backend/app/eval_experiments.py`, `docs/MODEL_EXPERIMENT_RESULTS.md`). | AI | – | In progress | By TL, on branch `feature/model-accuracy-experiments`; no pull request yet. |
| SCRUM-45 Expand the application to evaluate more fruits | Tomato and apple guides, produce types, mobile screens; tomato and apple datasets (PR #15). | TA | – | In progress | PR #15 (by TM) open. |
| SCRUM-46 Create the unit test for backend and frontend | Backend tests with pytest; mobile tests with Bun. | TM | – | In progress | Backend: 140 passed on `main` (18 Nov 2026), see [TEST_RESULTS](TEST_RESULTS.md#sprint-2-unit-test-run). More tests in PR #12, #15, #17. |

### Risks and blockers

- Most Sprint 2 work sits in open pull requests or side branches. Until it is merged, `main` does not show the increment.
- The local model is slow (10–74 s per answer) and times out on photos, which makes the photo demo unreliable (E-07).
- Nothing checks that a photo really shows a supported fruit, so wrong results can be saved (E-08).

---

## Scrum Events

### Project update at Discord

### Sprint Review
- **Date:** 19 November 2026
- **Outcome:** To be recorded after the review: which items were accepted, which stay open, and the feedback. See [`docs/SPRINT_2_REVIEW.md`](SPRINT_2_REVIEW.md).

### Sprint Retrospective
- **Outcome:** Documented in [`docs/SPRINT_2_REVIEW.md`](SPRINT_2_REVIEW.md).

