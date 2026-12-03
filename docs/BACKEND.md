# Backend documentation — Sprint 1

This document describes the implemented RipeWise FastAPI backend and local verification commands.

---

## 1. Overview & Architecture

The backend is built with **FastAPI** (Python 3.12) managed via **uv**. It serves the mobile app over local Wi-Fi, provides reviewed selection guidance from SQLite, executes multimodal produce assessments via LangChain and local vision models, and exposes an MCP (Model Context Protocol) tool interface.

### How RipeWise Works (At a Glance)

```mermaid
flowchart LR
    A["📱 Mobile App"] -->|"1. Upload photo"| B["⚡ FastAPI Backend"]
    B -->|"2. Analyze photo"| C["🤖 Vision Model / LangChain"]
    C -->|"3. Look up guidance"| D[("🗄️ SQLite Database")]
    B -->|"4. Return assessment"| A
```

### The 4-Step Scan Process

1. **Upload**: You take a photo of a banana, apple or tomato in the mobile app. The app uploads it to `POST /api/v1/scans`.
2. **Validation**: The backend checks JPEG/PNG format, a 10 MiB byte limit and a 20-million-pixel bound, then verifies that the raster fully decodes. The decoded format determines the MIME sent to the model.
3. **Assessment**:
   - In **Model Mode** (`MODEL_MODE=model`): The backend asks the model two image questions with no tools. The model is Qwen3.5-0.8B on llama-server with four ripeness add-ons loaded and switched off; each request turns on one add-on with `"lora":[{"id":N,"scale":1}]`. Thinking is off, temperature is 0 and each answer is at most 64 tokens. Pass 1 (add-on 0) names the fruit: `banana`, `apple`, `tomato`, `none` or `unclear`. Pass 2 uses add-on 1 (banana), 2 (apple) or 3 (tomato) and gives that fruit's stage. The stage is mapped to the app's ripeness values (see [ASSESSMENT_LABELS.md](ASSESSMENT_LABELS.md#per-fruit-stages)). `none` gives status `unsupported`, `unclear` gives status `unclear`, and an `unclear` stage gives status `unclear` with the produce set. `visible_condition` is always `null`, and a limitation says condition is not checked. Observations, the selection note and limitations are fixed texts per fruit and stage. The `expected_produce` form field is not sent to the model; if it differs from the fruit the model names, a limitation says what the photo looks like. For an assessed scan there is a third call to the plain model (every add-on at scale 0, no image, `tool_choice` `required`, at most 128 tokens) that offers the `get_produce_guide` tool for the fruit and stage. If the reply is exactly one call with that fruit and stage, the backend runs the real tool and attaches the guide it returns. Otherwise (no call, other arguments, a tool or model error, a timeout) the backend looks up the stored selection guide itself, as before. This step never fails a scan and counts toward the same deadline. `MODEL_SCAN_GUIDE_TOOL=false` turns it off. `unclear` and `unsupported` scans make no third call. The log says whether the guide came from a tool call or the fallback. Each answer must be valid JSON in the strict schema; if it is not, the model is asked once more, and a second invalid answer is an error (502). A server that is down gives 503 and a timeout gives 504. Inference has one aggregate deadline (`MODEL_TIMEOUT_SECONDS`) with automatic client retries disabled. This does not include upload time or guarantee total HTTP duration below the phone's 90-second deadline. The scan result reports `inference.model` as `qwen3.5-0.8b + ripeness add-ons r29`.
   - In **Mock Mode** (`MODEL_MODE=mock`): The backend returns sample visible-appearance data marked `inference.mode=mock`, without model analysis.
4. **History & Result**: The assessment is saved into SQLite history and returned as structured JSON to the phone.

5. **Nutrition Facts** (`GET /api/v1/facts/banana`): Queries Fruityvice for nutrition facts and caches results in SQLite so repeated lookups are instant and offline-friendly.
6. **MCP Tools** (`just mcp-client`): `scripts/mcp_guide_server.py` shares every read-only LangChain tool from `backend/app/tools.py` (see [DATABASE.md](DATABASE.md#model-tools)) as **Model Context Protocol** tools, so other MCP clients can query them directly. Names, arguments and results come from `backend/app/tools.py`, so the app and MCP cannot drift apart. The text assistant (`backend/app/model.py --mcp`) uses `langchain-mcp-adapters` to load these MCP tools into LangChain; its trace records `"tools_via": "mcp"`. The photo scan uses only `get_produce_guide`, called directly rather than through MCP, after its two image questions.

### Multi-agent scan flow (`MODEL_SCAN_FLOW=graph`)

The same model scan can run as a LangGraph graph of agents (`backend/app/services/scan_graph.py`). Each agent has one job and its own model setup:

| Agent | Model setup | Job |
| --- | --- | --- |
| `sorter` | Qwen + add-on 0 | Names the fruit: `banana`, `apple`, `tomato`, `none` or `unclear` |
| `banana_expert`, `apple_expert`, `tomato_expert` | Qwen + that fruit's add-on (1, 2, 3) | Grades that fruit's own stage, or `unclear` |
| `build_result` | No model | Builds the scan result from the fruit and stage |
| `guide_agent` | Plain Qwen (add-ons off) + `get_produce_guide` tool | Adds the stored guide to an assessed scan, with the database lookup as fallback |

A router (plain Python, not a model) sends the photo from the sorter to the right expert. `none` and `unclear` skip the experts. Only an `assessed` result goes on to `guide_agent`.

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

Both flows share the same step helpers in `inference.py` (`sort_fruit`, `grade_stage`, `build_addon_result`, `attach_scan_guide`), so they send exactly the same model calls and give the same scans. `inference.duration_ms` covers the two image questions in both, not the guide step. Every model-scan test in `tests/test_addon_scan.py` runs against both flows (the flow fixture applies to every test there automatically), and `tests/test_scan_graph.py` covers the graph's shape, routing, timing and deadline. The trained prompts and schemas are unchanged. `pipeline` stays the default. To print the graph from the code:

```bash
cd backend && uv run python -c "from app.services.scan_graph import SCAN_GRAPH; print(SCAN_GRAPH.get_graph().draw_mermaid())"
```

---

## 2. Implemented Endpoints

All endpoints conform to the contract defined in [API.md](API.md) and use the shared vocabulary defined in [ASSESSMENT_LABELS.md](ASSESSMENT_LABELS.md).

| Method   | Path                       | Description                                                                                   | Response status                    |
| :------- | :------------------------- | :-------------------------------------------------------------------------------------------- | :--------------------------------- |
| `GET`    | `/health`                  | Backend liveness and active inference mode (`mock` or `model`).                               | `200 OK`                           |
| `POST`   | `/api/v1/scans`            | Multipart image upload for ripeness and condition assessment.                                 | `200 OK`                           |
| `GET`    | `/api/v1/scans`            | Paginated scan history (`limit`, `offset`). Ordered newest first.                             | `200 OK`                           |
| `GET`    | `/api/v1/scans/{id}`       | Retrieve a specific scan record by ID.                                                        | `200 OK` / `404 Not Found`         |
| `DELETE` | `/api/v1/scans/{id}`       | Delete a scan record by ID.                                                                   | `204 No Content` / `404 Not Found` |
| `GET`    | `/api/v1/guides/{produce}` | Retrieve reviewed selection guidance (supports `banana`).                                     | `200 OK` / `404 Not Found`         |
| `GET`    | `/api/v1/facts/{produce}`  | Retrieve nutrition data with source provenance (`cached`, `live`, `stale`, or `unavailable`). | `200 OK`                           |
| `GET`    | `/api/v1/recipes`          | Recipe suggestions for a scan result (RAG): matching recipes plus a short suggestion.        | `200 OK` / `422`                   |

### Recipe suggestions after a scan (RAG)

After a scan, the app calls `GET /api/v1/recipes?produce=…&stage=…` and shows the result under the scan. There is no chat. `backend/app/services/recipes.py`:

1. **Retrieve:** each `## Recipe:` section in `data/recipes/` is one chunk, tagged with its item and stage. The scan's item and stage filter the chunks, so a scan never gets recipes for another stage. Optional `notes` (scan observations) rank what is left: by meaning with an embedding model when `RAG_EMBEDDING_BASE_URL` is set, otherwise by word match. With 25 recipes the filter does most of the work; ranking is there for a larger corpus.
2. **Generate:** Qwen writes a one- or two-sentence suggestion from the retrieved recipes only, without food-safety verdicts. The reply is checked before it is shown: it must name a retrieved recipe and not name another recipe from the corpus, give no safety verdict, contain no unfinished thinking text and stay under 60 words. A reply that passes is cached per item, stage, notes and recipe list. In `MODEL_MODE=mock`, or if the model fails, times out or its reply fails a check, a template sentence is used, so the recipes always show.

Loading the corpus and the optional embedding call run in a worker thread, so a slow embedding server never holds up other requests. After an embedding failure, keyword ranking is used for 60 seconds before the server is tried again.

Check the suggestions for all 12 item and stage pairs (a scan returns 9 of them: banana 4 stages, apple 3, tomato 2) with `uv run python -m app.eval_recipes` (grounded in the retrieved recipes, no recipes from other stages, no safety verdict, short).

---

## 3. Database & Storage Architecture

Implemented in `backend/app/db/` using Python's standard `sqlite3` module:

- `migrations/`: Numbered schema migrations with foreign keys enabled.
- `produce_guides`: Stores reviewed guide metadata and versioning (`banana-selection`, version 2).
- `guide_points`: Stores individual guidance points mapped to ripeness stages (`unripe`, `turning`, `ripe`, `overripe`, `any`) and topics (`appearance`, `storage`, `uses`, `defects`).
- `guide_sources`: Authoritative source citations (e.g., USDA Visual Aid, USDA Shipping Point & Market Inspection Instructions).
- `scans`: Stores scan metadata, observations, limitations, and inference timing. Uploaded photos are not retained in history or application storage; multipart handling may use temporary spooled files.
- `facts_cache`: Stores validated 100 g nutrition, source attribution and fetch/expiry timestamps.

API and MCP access resolve `DATABASE_PATH` from shared settings, relative to the repository root. Initialize/migrate and seed the database explicitly before use; the read-only MCP server opens the configured existing file only when a tool is called, without import-time database creation or migration. Stored guide v2 remains pending teammate review as described in [DATABASE.md](DATABASE.md).

---

## 4. Development & Verification Commands

Routine commands are defined in the root `Justfile`.

Automated tests use isolated storage and controlled model/provider responses. Physical phone/API/SQLite and nutrition-provider checks passed, while the laptop model output and recognition were not ready when last checked on 3 November (on-phone scanning in release 1.0.2 is described separately); see [verified results and limitations](TEST_RESULTS.md).

```bash
# Start backend server with auto-reload on http://127.0.0.1:8000
just dev-backend

# Initialize SQLite with stored guidance and optional sample records
just db-init --samples

# Run the backend test suite
just test-backend

# Run the MCP client demo
just mcp-client

# Ask the text assistant (needs llama-server); --mcp loads the same tools
# through the MCP server instead of importing them (LangChain as MCP client)
cd backend
uv run python -m app.model "How should I store a ripe banana?"
uv run python -m app.model "How should I store a ripe banana?" --mcp
cd ..

# Check formatting and linting (Python + mobile)
just format-check

# Fix formatting and apply linters
just format
```

---

## 5. Configuration Reference (`.env`)

Copy the root `.env.example` to `.env`. Its values override the defaults in backend [Settings](../backend/app/config.py); exported environment variables take precedence. Restart the backend after changes because settings are cached. `MODEL_*` settings are backend-only. Supply `EXPO_PUBLIC_API_URL` to the mobile build through Just or an explicitly exported environment; direct Expo commands must receive or load it explicitly. Phone Settings can override that initial address at runtime.

```dotenv
# Inference mode: 'mock' (instant) or 'model' (calls local LLM)
MODEL_MODE=mock
MODEL_BASE_URL=http://127.0.0.1:8090/v1
MODEL_NAME=qwen3.5-0.8b
MODEL_API_KEY=
# Aggregate budget for all scan model calls: finite, greater than 0, below 90 seconds
MODEL_TIMEOUT_SECONDS=85
# The add-on scan ignores the three settings below (each pass is fixed: thinking off,
# temperature 0, 64 tokens); only the older single-call experiment path uses them.
# Largest number of tokens the model may produce for one answer.
MODEL_MAX_TOKENS=2048
# Thinking tokens per answer: a whole number below MODEL_MAX_TOKENS (a blank value is rejected).
MODEL_THINKING_BUDGET=512
# Thinking on or off. Set false for the retrained ripeness model
# (qwen3.5-0.8b-ripeness-b1), which is tuned and tested with thinking off;
# the budget above is then not sent.
MODEL_THINKING=true
# Let the plain model fetch the guide with a tool call (falls back to a database lookup). Set false to skip.
MODEL_SCAN_GUIDE_TOOL=true
# Model scans: 'pipeline' (one function) or 'graph' (the same calls as LangGraph agents).
MODEL_SCAN_FLOW=pipeline
# Recipe RAG: OpenAI-compatible embedding endpoint (e.g. llama-server --embeddings). Empty: keyword search.
RAG_EMBEDDING_BASE_URL=
RAG_EMBEDDING_MODEL=nomic-embed-text-v1.5

# SQLite database file path
DATABASE_PATH=backend/data/ripewise.db

# Mobile API URL for Expo dev client
EXPO_PUBLIC_API_URL=http://192.168.1.100:8000

# Backend/browser CORS origins, expressed as a JSON list
CORS_ORIGINS=["*"]
```

The model URL is laptop loopback for llama.cpp; the model name must match its served alias.

To serve the model, run `just model-server`. It loads the base Qwen3.5-0.8B Q4_K_M and `mmproj-BF16` files from the model folder (set with `MODEL_DIR`) and the four add-ons from `models/ripeness-addons/`, on port 8090 (Jenkins uses 8080) with the alias `qwen3.5-0.8b`. It then runs `just model-addons-off`, which sets every add-on scale to 0 so a request without a `lora` field runs the plain model. Run the backend with `MODEL_MODE=model`. Replace the mobile URL with the laptop's LAN address; phone loopback reaches the phone itself unless an explicit ADB reverse tunnel is configured. The launch command controls the backend's listening host and port: `just dev-backend` currently uses `0.0.0.0:8000`.

Image formats/limits remain named API-contract constants in [images.py](../backend/app/services/images.py). The provider URL, cache lifetime and request timeout remain named constants in [nutrition.py](../backend/app/services/nutrition.py).
