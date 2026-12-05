# Backend

The FastAPI backend (Python 3.12, managed with uv) serves the phone app over the local network. It reads reviewed guides and history from SQLite, runs photo assessments with a local vision model through LangChain, and exposes read-only tools over MCP. The endpoints are in [API.md](API.md).

```mermaid
flowchart LR
    A["📱 Mobile App"] -->|"1. Upload photo"| B["⚡ FastAPI Backend"]
    B -->|"2. Analyze photo"| C["🤖 Vision Model / LangChain"]
    C -->|"3. Look up guidance"| D[("🗄️ SQLite Database")]
    B -->|"4. Return assessment"| A
```

## Scan flow

1. The app uploads a photo to `POST /api/v1/scans`.
2. The backend accepts JPEG and PNG only, up to 10 MiB and 20 million pixels. It decodes the whole image before going on.
3. The backend assesses the photo in one of two modes:
   - **Mock mode** (`MODEL_MODE=mock`) returns sample results marked `inference.mode: mock`. No model runs.
   - **Model mode** (`MODEL_MODE=model`) runs two passes with the Qwen3.5-0.8B model and its ripeness add-ons, then attaches the guide. The pass rules are in [Two-pass model scan](API.md#two-pass-model-scan).
4. The result is saved to SQLite history and returned as JSON.

Nutrition facts (`GET /api/v1/facts/{produce}`) come from Fruityvice and are cached in SQLite for 24 hours. See [Nutrition facts](API.md#nutrition-facts).

## Multi-agent scan flow (`MODEL_SCAN_FLOW=graph`)

The model scan can also run as a LangGraph graph of agents (`backend/app/services/scan_graph.py`). Both flows call the same step helpers in `inference.py` and send the same model calls, so they give the same results. `pipeline` stays the default.

| Agent | Model setup | Job |
| --- | --- | --- |
| `sorter` | Qwen + add-on 0 | Names the fruit: `banana`, `apple`, `tomato`, `none` or `unclear` |
| `banana_expert`, `apple_expert`, `tomato_expert` | Qwen + that fruit's add-on (1, 2, 3) | Grades that fruit's stage, or `unclear` |
| `build_result` | No model | Builds the scan result |
| `guide_agent` | Plain Qwen + `get_produce_guide` tool | Adds the stored guide to an assessed scan |

A plain Python router sends the photo to the right expert. `none` and `unclear` skip the experts.

```mermaid
graph TD
  start([start]) --> sorter
  sorter -.banana.-> banana_expert
  sorter -.apple.-> apple_expert
  sorter -.tomato.-> tomato_expert
  sorter -.none / unclear.-> build_result
  banana_expert --> build_result
  apple_expert --> build_result
  tomato_expert --> build_result
  build_result -.assessed.-> guide_agent
  build_result -.unclear / unsupported.-> done([end])
  guide_agent --> done
```

To print the graph:

```bash
cd backend && uv run python -c "from app.services.scan_graph import SCAN_GRAPH; print(SCAN_GRAPH.get_graph().draw_mermaid())"
```

## MCP tools

`scripts/mcp_guide_server.py` serves the five read-only tools from `backend/app/tools.py` over stdio (Model Context Protocol). Names, arguments and results come from that file, so the app and MCP cannot drift apart. `just mcp-client` runs a demo client. `python -m app.model --mcp` loads the same tools into the text assistant through LangChain.

## Recipe suggestions

`GET /api/v1/recipes` (RAG) matches recipes from `data/recipes/` by item and stage, ranks them with optional scan notes, and asks the model for a short suggestion. The model reply is checked before use; a template sentence replaces it when the check fails. The rules are in [Recipe suggestions](API.md#recipe-suggestions).

Check all 12 item and stage pairs with:

```bash
cd backend && uv run python -m app.eval_recipes
```

## Storage

SQLite via Python's `sqlite3` module. The tables are `produce_guides`, `guide_sources`, `guide_points`, `scans` and `facts_cache`. See [DATABASE.md](DATABASE.md).

## Commands

Routine commands are in the root `Justfile`.

```bash
just dev-backend          # API with auto-reload on 0.0.0.0:8000
just db-init --samples    # create the database, load guides and sample history
just test-backend         # backend tests (isolated storage, controlled model responses)
just mcp-client           # MCP client demo
just model-server         # local model server on port 8090 (see Configuration)
just format-check         # formatting and lint for Python and mobile

cd backend
uv run python -m app.model "How should I store a ripe banana?"        # text assistant (needs the model server)
uv run python -m app.model "How should I store a ripe banana?" --mcp  # same, tools loaded through MCP
```

Physical phone checks are in [TEST_RESULTS.md](TEST_RESULTS.md).

## Configuration

Settings load from the `.env` file at the repository root. Copy [`.env.example`](../.env.example) to `.env` and list every key there. Exported environment variables take precedence over `.env`. Restart the backend after any change, because settings are cached. `MODEL_*` settings are read by the backend only. The model server runs with `just model-server` on port 8090 with the alias `qwen3.5-0.8b` and switches the add-ons off once it is up (`just model-addons-off` does it again by hand). Set `MODEL_MODE=model` for the backend to use it.
