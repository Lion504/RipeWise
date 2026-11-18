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

Status comes from the repository on 18 November 2026: **Done** means merged into `main`; **In progress** means work is currently active or undergoing evaluation. Owners are the Jira assignees from the [Product Backlog](PRODUCT_BACKLOG.md). Estimates come from Jira.

| Item | Implementation tasks | Owner(s) | Estimate | Status |
|---|---|---|---|---|
| SCRUM-16 Return predictions with uncertainty information | Results can be `unclear` with no labels; every missing label needs a written limitation (`backend/app/schemas.py`). Dark or blurry photos get `unclear` before the model runs. | AI | – | In progress |
| SCRUM-25 Improve error handling and safe behavior | Photo quality check before the model; answers checked against the label rules; only the guide tool offered during a photo scan. | TM | – | Done |
| SCRUM-20 Support text-only requests | Text questions answered by Qwen with the database tools: `uv run python -m app.model "<question>"`. | TM | – | Done |
| SCRUM-32 Improve frontend functionality | Scan photo shown in history. Compare-scans screen, fruit names, multi-fruit wording. | TL | – | Done |
| SCRUM-37 Demonstrate an improved MCP integration | MCP server shares the app's 5 tools (`scripts/mcp_guide_server.py`); the assistant loads them through the MCP client with `--mcp` (`backend/app/model.py`); new tools `list_supported_produce`, `get_nutrition_facts`, `compare_scans`. | TM | – | Done |
| SCRUM-40 Improved upload and analyze the fruit image | Shrink photos to 768 px; answer unreadable photos early. | TL | – | Done |
| SCRUM-42 Sprint 2 update the GitHub documentation, presentation | Product Vision, Product Backlog, Sprint 1 Backlog and Review, Sprint 2 Backlog and Evaluation. Sprint 2 Review, presentation. | TA | – | Done |
| SCRUM-44 Improve model accuracy | Experiment runner and results (`backend/app/eval_experiments.py`, `docs/MODEL_EXPERIMENT_RESULTS.md`). | AI | – | In progress |
| SCRUM-45 Expand the application to evaluate more fruits | Tomato and apple guides, produce types, mobile screens; tomato and apple datasets. | TA | – | Done |
| SCRUM-46 Create the unit test for backend and frontend | Backend tests with pytest; mobile tests with Bun. | TM | – | Done |


## Scrum Events

### Project update at Discord

### Sprint Review
- **Date:** 19 November 2026
- **Outcome:** To be recorded after the review: which items were accepted, which stay open, and the feedback. See [`docs/SPRINT_2_REVIEW.md`](SPRINT_2_REVIEW.md).

### Sprint Retrospective
- **Outcome:** Documented in [`docs/SPRINT_2_REVIEW.md`](SPRINT_2_REVIEW.md).

