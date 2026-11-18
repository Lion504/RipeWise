# RipeWise

> **Helping inexperienced buyers understand visible ripeness and condition so they can make their own produce-selection decisions.**

A banana-first Android school project that lets a shopper photograph a piece of produce and request structured ripeness observations, a visible-condition assessment, selection guidance, and an honest list of what a camera cannot tell them.

---

## Product Vision

**The core interaction is simple:** open camera → photograph one banana → read the visible observations, ripeness assessment, and limitations → optionally browse history or look up nutrition facts.

RipeWise explains what the eye can see — peel colour, spotting, and surface damage — and is explicit about what it cannot: internal quality, contamination, smell, firmness, or a precise shelf life. The intended response can be "unclear" when evidence is insufficient; current model output is not yet reliable.

The end-of-course scope is a **reliable banana workflow plus up to two additional produce types** (proposed: apple and tomato), each with its own reviewed guide and evaluation set. General fruit and vegetable coverage is the longer-term direction, not an eight-week promise.

### What makes RipeWise different

| Principle | What it means in the app |
|---|---|
| **Visible-only** | Every observation is based solely on the photograph. No internal-quality or food-safety verdicts. |
| **Honest limitations** | Every scan response includes a list of what the camera cannot assess. |
| **Reviewed guidance** | Reviewed guidance comes from source-cited guides; visual observations are model-generated and can be wrong. |
| **User decides** | The app gives observations and notes; the buyer makes the selection. |
| **Auditable history** | Validated API results are stored in laptop SQLite; Preview history stays on the device. |

---

## Sprint 1 baseline and Sprint 2 increment

- **Sprint 1:** photograph a banana in the Android app → the backend asks a local Qwen vision model → the model looks up the reviewed guide in SQLite → the result is saved and shown, with history and Fruityvice nutrition facts.
- **Sprint 2:** the app's tools are shared through an **MCP server**, and the assistant can load them through an **MCP client**. Three new tools: supported produce, nutrition facts and scan comparison. Later in the sprint, Qwen3.5-0.8B with four small ripeness add-ons was connected to the app for banana, apple and tomato photos (PR #21). See the [Sprint 2 Review](docs/SPRINT_2_REVIEW.md).

**Two choices that differ from the course brief:**

- **Interface: the Android app, not Streamlit.** RipeWise is a phone camera product and the Android app was already the working interface in Sprint 1.
- **Model access: local llama.cpp, not Groq.** The goal is to run the model on the user's own hardware, and later on the phone. Groq is a hosted service.

---

## Stack

| Layer | Technology |
|---|---|
| **Mobile** | Expo / React Native + TypeScript, managed with Bun |
| **Backend** | Python FastAPI + LangChain + SQLite, managed with uv |
| **Model serving** | Local Qwen3.5-0.8B vision with four ripeness add-ons ([`models/ripeness-addons/README.md`](models/ripeness-addons/README.md)) through llama.cpp |
| **Experiments** | Colab notebooks with PyTorch and reusable Python modules |

---

## How it works

```mermaid
flowchart LR
  A[Android: Expo + TypeScript] -->|Photo over local Wi-Fi| B[Python FastAPI on laptop]
  B --> L[LangChain model connector and typed tools]
  L -->|Local compatible API| C[llama.cpp server: Qwen 3.5 vision]
  L -->|Reviewed guide lookup| D
  B --> D[(SQLite: guides, scans, facts cache)]
  B -->|Optional facts lookup| E[Fruityvice external API]
  F[Colab notebook: experiments and evaluation] -->|Reviewed prompt/code + recorded evidence| G[Repository Python modules]
  G --> B
```

1. **Upload** — the mobile app sends a JPEG/PNG to `POST /api/v1/scans`.
2. **Validate** — the backend checks format, byte limit (10 MiB) and pixel limit (20 MP).
3. **Assess** — the model runs in two steps: step 1 names the fruit (banana, apple, tomato, none or unclear); step 2 uses that fruit's ripeness add-on for the stage. Then the plain model makes a required `get_produce_guide` tool call with the fruit and stage, and the backend runs the tool. If the call is missing, wrong, fails or takes over 10 s, the backend looks the guide up itself (setting `MODEL_SCAN_GUIDE_TOOL`). Visible condition is not checked (shown as "Not checked"), and the notes are fixed texts with no eating advice.
4. **Store & return** — the structured scan is saved to SQLite and returned as JSON.

Text questions ("Compare my last two scans") go to the assistant in `backend/app/model.py`, which can use all 5 tools: `get_produce_guide`, `get_scan_history`, `list_supported_produce`, `get_nutrition_facts` and `compare_scans`. With `--mcp` it gets them through MCP:

```mermaid
flowchart LR
  Q[Question] --> M[Qwen on llama.cpp]
  M -->|tool call| C[MCP client: app/model.py]
  C -->|stdio| S[MCP server: scripts/mcp_guide_server.py]
  S --> D[(SQLite, read-only)]
  S --> F[Fruityvice API]
  S -->|tool result| C --> M --> A[Answer]
```

---

## Project documents

| Document | Contents |
|---|---|
| [Project plan and architecture](docs/PLAN.md) | Sprint roadmap, architecture decisions, shared runtime |
| [Developer notes and repository map](DEV.md) | Setup, workflow, local checks |
| [Backend architecture and implementation](docs/BACKEND.md) | Endpoints, database, inference modes |
| [API contract](docs/API.md) | Request and response shapes |
| [Database design](docs/DATABASE.md) | Schema, tables, migrations |
| [Assessment label definitions](docs/ASSESSMENT_LABELS.md) | Ripeness and condition vocabulary |
| [Dataset sources and evaluation method](docs/DATASETS.md) | BananaImageBD and evaluation protocol |
| [Implementation and testing status](docs/TEST_RESULTS.md) | Passing tests and known issues |
| [Product vision](docs/PRODUCT_VISION.md) | Target users, problem, value, and first-version scope |
| [Product backlog](docs/PRODUCT_BACKLOG.md) | All 28 backlog items across Sprint 1, 2, and 3 |
| [Sprint 1 backlog](docs/SPRINT_1_BACKLOG.md) | Sprint goal, tasks, owners, status, and blockers |
| [Sprint 1 evaluation](docs/SPRINT_1_EVALUATION.md) | Scenario tests and ripeness metrics |
| [Sprint 1 deliverables](docs/sprint_deliverables/sprint1_deliverables.md) | Submission checklist and evidence |
| [Sprint 1 review](docs/SPRINT_1_REVIEW.md) | Feedback from Sprint Review |
| [Sprint 2 backlog](docs/SPRINT_2_BACKLOG.md) | Sprint goal, the 10 items, owners, status, evidence, risks |
| [Sprint 2 evaluation](docs/SPRINT_2_EVALUATION.md) | Scenarios E-01 to E-12 (Sprint 1 reruns, MCP, photo scans), with an update after the model merge, traces in `evaluation/traces/sprint2/` |
| [Sprint 2 unit test results](docs/TEST_RESULTS.md#sprint-2-unit-test-run) | Backend test run grouped by area, and the count after the model merge |
| [Sprint 2 review](docs/SPRINT_2_REVIEW.md) | What was done, feedback, retrospective |


---

## Quick start

```sh
# Copy environment template (keep .env out of Git)
if [ ! -e .env ]; then cp .env.example .env; fi

# Install backend and mobile dependencies
just setup-backend
just setup-mobile

# Initialise the local SQLite database (--samples adds mock scan history)
just db-init --samples

# Start the backend (mock mode — no model required)
MODEL_MODE=mock just dev-backend

# Run backend tests
just test-backend
```

Run `just` to list all available commands. See [DEV.md](DEV.md#dependency-setup) for prerequisites and full setup instructions.

---

## Running with the real model

Start these in order, each in its own terminal.

**1. Model server.** `just model-server` serves Qwen3.5-0.8B with its vision file and the four ripeness add-ons on port 8090 (Jenkins uses 8080). Set `MODEL_DIR` to the folder with the model files (see `Justfile` and [models/ripeness-addons/README.md](models/ripeness-addons/README.md)).

**2. Settings.** In `.env` set `MODEL_MODE=model`, `MODEL_BASE_URL=http://127.0.0.1:8090/v1` and `MODEL_NAME=qwen3.5-0.8b`. No API key is needed for a local server; never commit `.env`.

**3. Backend:** `just dev-backend`.

**4. Android app:** set `EXPO_PUBLIC_API_URL` in `.env` to the laptop's LAN address, then `just mobile-start` (see [mobile/README.md](mobile/README.md)).

## MCP server and client

The MCP server (`scripts/mcp_guide_server.py`) exposes the app's 5 tools, read-only. You do not start it yourself: the client starts it as a subprocess (stdio).

```sh
# Assistant using the tools through MCP (needs a llama.cpp server on MODEL_BASE_URL)
cd backend && uv run python -m app.model "Compare my last two scans" --mcp

# Save the full tool-call trace
cd backend && uv run python -m app.model "How much sugar is in a banana?" --mcp --trace trace.json

# MCP client demo without the model: lists the tools and calls them directly
just mcp-client
```

The trace shows `tools_via: mcp` when the tools came through MCP. This is the path tested in evaluation cases E-04 to E-06.

## Tests and evaluation

```sh
just test-backend   # 298 backend unit tests on main after PR #21, no model or network needed
just test-mobile    # mobile type check and 98 tests on main after PR #21
```

- Unit test results: [TEST_RESULTS](docs/TEST_RESULTS.md#sprint-2-unit-test-run).
- Assistant evaluation: [SPRINT_2_EVALUATION](docs/SPRINT_2_EVALUATION.md), traces in `evaluation/traces/sprint2/`.

## Current limitations

- Photo scans take about 0.5–1.2 s on the laptop with the add-ons. Earlier runs took 10–85 s and some timed out.
- Visible condition is not checked in photo scans (shown as "Not checked"). The model is not told which fruit the user chose; a mismatch adds a note.
- Small bananas in the frame may be missed.
- A text question can still get a food-safety verdict (E-03).
- The MCP path runs from the command line; the Android app's photo scan calls the tools directly.
- The dark/blurry photo check and 768 px resize from PR #12 are not on `main`. On `main`, photos are shrunk to 224 px and the model itself answers dark or blurry photos as `unclear` (E-09, E-10).

---

## Licence

School project — no licence granted for external use. Dataset sources: [BananaImageBD v2](https://data.mendeley.com/datasets/zf69k9kgzb/2) (CC BY 4.0). Qwen 3.5 model weights: Apache 2.0.
