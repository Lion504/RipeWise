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

1. **Upload**: You take a photo of a banana in the mobile app. The app uploads it to `POST /api/v1/scans`.
2. **Validation**: The backend checks JPEG/PNG format, a 10 MiB byte limit and a 20-million-pixel bound, then verifies that the raster fully decodes. In model mode the photo is then prepared for the model (`prepare_for_model` in `services/images.py`): camera rotation applied, transparency put on white, shrunk to at most 768 px and sent as JPEG. A very dark photo (mean grey level below 35) or one with almost no detail (99.9th percentile edge strength below 12) is answered as `unclear` straight away, without calling the model; the limits are loose so real photos, including a small fruit on a plain table, still reach the model.
3. **Assessment & Tool Calling**:
   - In **Model Mode** (`MODEL_MODE=model`): The LangChain adapter supports one tool-call batch and one final model turn. The final turn omits tool definitions, explicitly sets `tool_choice="none"` and sends the assessment JSON schema as `response_format`, so llama.cpp can only produce JSON in that shape (at most five observations or limitations, 400 characters each). A direct answer without tool calls is used when valid; otherwise the model is asked once more with the schema. Every answer is also checked against the output rules in [BANANA_LABELS.md](BANANA_LABELS.md#annotation-and-output-rules) (no food-safety verdict, eating advice, freshness percentage or buying decision; spotting alone is not a defect); a rule-breaking answer is rejected and logged. Returned content must still pass strict JSON/schema validation. The prompt asks for `get_produce_guide`; a scan references only the guide actually returned by a successful lookup. No lookup means a null guide reference. Inference has one aggregate deadline, default 75 seconds, with automatic client retries disabled. This does not include upload time or guarantee total HTTP duration below the phone's 90-second deadline.
   - In **Mock Mode** (`MODEL_MODE=mock`): The backend returns sample visible-appearance data marked `inference.mode=mock`, without model analysis.
4. **History & Result**: The assessment is saved into SQLite history and returned as structured JSON to the phone.

5. **Nutrition Facts** (`GET /api/v1/facts/banana`): Queries Fruityvice for nutrition facts and caches results in SQLite so repeated lookups are instant and offline-friendly.
6. **MCP Tools** (`just mcp-client`): `scripts/mcp_guide_server.py` shares every read-only LangChain tool from `backend/app/tools.py` (see [DATABASE.md](DATABASE.md#model-tools)) as **Model Context Protocol** tools, so other AI assistants (Claude, Cursor, Antigravity) can query them directly. Names, arguments and results come from `backend/app/tools.py`, so the app and MCP cannot drift apart. The text assistant (`backend/app/model.py --mcp`) uses `langchain-mcp-adapters` to load these MCP tools into LangChain; its trace records `"tools_via": "mcp"`. The photo scan keeps using the tools directly.

---

## 2. Implemented Endpoints

All endpoints conform to the contract defined in [API.md](API.md) and use the shared vocabulary defined in [BANANA_LABELS.md](BANANA_LABELS.md).

| Method   | Path                       | Description                                                                                   | Response status                    |
| :------- | :------------------------- | :-------------------------------------------------------------------------------------------- | :--------------------------------- |
| `GET`    | `/health`                  | Backend liveness and active inference mode (`mock` or `model`).                               | `200 OK`                           |
| `POST`   | `/api/v1/scans`            | Multipart image upload for ripeness and condition assessment.                                 | `200 OK`                           |
| `GET`    | `/api/v1/scans`            | Paginated scan history (`limit`, `offset`). Ordered newest first.                             | `200 OK`                           |
| `GET`    | `/api/v1/scans/{id}`       | Retrieve a specific scan record by ID.                                                        | `200 OK` / `404 Not Found`         |
| `DELETE` | `/api/v1/scans/{id}`       | Delete a scan record by ID.                                                                   | `204 No Content` / `404 Not Found` |
| `GET`    | `/api/v1/guides/{produce}` | Retrieve reviewed selection guidance (supports `banana`).                                     | `200 OK` / `404 Not Found`         |
| `GET`    | `/api/v1/facts/{produce}`  | Retrieve nutrition data with source provenance (`cached`, `live`, `stale`, or `unavailable`). | `200 OK`                           |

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

Automated tests use isolated storage and controlled model/provider responses. Physical phone/API/SQLite and nutrition-provider checks passed, while local model output and recognition remain unready; see [verified results and limitations](TEST_RESULTS.md).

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
MODEL_BASE_URL=http://127.0.0.1:8080/v1
MODEL_NAME=qwen3.5-0.8b
MODEL_API_KEY=
# Aggregate model/tool-turn budget: finite, greater than 0, below 90 seconds
MODEL_TIMEOUT_SECONDS=75

# SQLite database file path
DATABASE_PATH=backend/data/ripewise.db

# Mobile API URL for Expo dev client
EXPO_PUBLIC_API_URL=http://192.168.1.100:8000

# Backend/browser CORS origins, expressed as a JSON list
CORS_ORIGINS=["*"]
```

The model URL is laptop loopback for llama.cpp; the model name must match its served alias. Replace the mobile URL with the laptop's LAN address; phone loopback reaches the phone itself unless an explicit ADB reverse tunnel is configured. The launch command controls the backend's listening host and port: `just dev-backend` currently uses `0.0.0.0:8000`.

Image formats/limits remain named API-contract constants in [images.py](../backend/app/services/images.py). The provider URL, cache lifetime and request timeout remain named constants in [nutrition.py](../backend/app/services/nutrition.py).
