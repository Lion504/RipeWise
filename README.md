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

## Stack

| Layer | Technology |
|---|---|
| **Mobile** | Expo / React Native + TypeScript, managed with Bun |
| **Backend** | Python FastAPI + LangChain + SQLite, managed with uv |
| **Model serving** | Local Qwen 3.5 vision (0.8B → 2B/4B) through llama.cpp |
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
3. **Assess** — LangChain calls the vision model, which may look up the reviewed guide via `get_produce_guide` or browse scan history via `get_scan_history`.
4. **Store & return** — the structured scan is saved to SQLite and returned as JSON.

---

## Project documents

| Document | Contents |
|---|---|
| [Project plan and architecture](docs/PLAN.md) | Sprint roadmap, architecture decisions, shared runtime |
| [Developer notes and repository map](DEV.md) | Setup, workflow, local checks |
| [Backend architecture and implementation](docs/BACKEND.md) | Endpoints, database, inference modes |
| [API contract](docs/API.md) | Request and response shapes |
| [Database design](docs/DATABASE.md) | Schema, tables, migrations |
| [Banana label definitions](docs/BANANA_LABELS.md) | Ripeness and condition vocabulary |
| [Dataset sources and evaluation method](docs/DATASETS.md) | BananaImageBD and evaluation protocol |
| [Implementation and testing status](docs/TEST_RESULTS.md) | Passing tests and known issues |
| [Product vision](docs/PRODUCT_VISION.md) | Target users, problem, value, and first-version scope |
| [Product backlog](docs/PRODUCT_BACKLOG.md) | All 28 backlog items across Sprint 1, 2, and 3 |
| [Sprint 1 backlog](docs/SPRINT_1_BACKLOG.md) | Sprint goal, tasks, owners, status, and blockers |
| [Sprint 1 evaluation](docs/SPRINT_1_EVALUATION.md) | Scenario tests and ripeness metrics |
| [Sprint 1 deliverables](docs/sprint_deliverables/sprint1_deliverables.md) | Submission checklist and evidence |
| [Sprint 1 review](docs/SPRINT_1_REVIEW.md) | Feedback from Sprint Review |
| [Sprint 2 evaluation](docs/SPRINT_2_EVALUATION.md) | Text assistant and MCP scenarios E-01 to E-06, traces in `evaluation/traces/sprint2/` |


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

## Licence

School project — no licence granted for external use. Dataset sources: [BananaImageBD v2](https://data.mendeley.com/datasets/zf69k9kgzb/2) (CC BY 4.0). Qwen 3.5 model weights: Apache 2.0.
