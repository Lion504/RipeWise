# Backend documentation — Sprint 1

This document describes the implemented architecture, endpoints, inference runtime, external integrations, and testing procedures for the RipeWise FastAPI backend completed in **Sprint 1 (Weeks 1–3)**.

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
2. **Validation**: The backend verifies the image format (JPEG/PNG) and size (under 10 MB).
3. **Assessment & Tool Calling**:
   - In **Model Mode** (`MODEL_MODE=model`): The local vision model inspects the peel color and markings. It triggers the LangChain `get_produce_guide` tool to fetch reviewed USDA selection advice from SQLite, using those points to construct the final advice.
   - In **Mock Mode** (`MODEL_MODE=mock`): The backend responds instantly with realistic assessment data for quick mobile and UI testing.
4. **History & Result**: The assessment is saved into SQLite history and returned as structured JSON to the phone.

### Additional Backend Modules

- **Nutrition Facts** (`GET /api/v1/facts/banana`): Queries Fruityvice for nutrition facts and caches results in SQLite so repeated lookups are instant and offline-friendly.
- **MCP Tool** (`just mcp-client`): Exposes the produce guide as an open **Model Context Protocol** tool so other AI assistants (Claude, Cursor, Antigravity) can query it directly.

---

## 2. Implemented Endpoints

All endpoints conform to the contract defined in [API.md](API.md) and use the shared vocabulary defined in [BANANA_LABELS.md](BANANA_LABELS.md).

| Method | Path | Description | Response status |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Backend liveness and active inference mode (`mock` or `model`). | `200 OK` |
| `POST` | `/api/v1/scans` | Multipart image upload for ripeness and condition assessment. | `200 OK` |
| `GET` | `/api/v1/scans` | Paginated scan history (`limit`, `cursor`). Ordered newest first. | `200 OK` |
| `GET` | `/api/v1/scans/{id}` | Retrieve a specific scan record by ID. | `200 OK` / `404 Not Found` |
| `DELETE` | `/api/v1/scans/{id}` | Delete a scan record by ID. | `204 No Content` / `404 Not Found` |
| `GET` | `/api/v1/guides/{produce}` | Retrieve reviewed selection guidance (supports `banana`). | `200 OK` / `404 Not Found` |
| `GET` | `/api/v1/facts/{produce}` | Retrieve nutrition data with source provenance (`cached`, `live`, or `unavailable`). | `200 OK` |

---

## 3. Database & Storage Architecture

Implemented in `backend/app/db/` using Python's standard `sqlite3` module:

- `schema.sql`: Strict schema definitions with foreign keys enabled.
- `produce_guides`: Stores reviewed guide metadata and versioning (`banana-selection`, version 2).
- `guide_points`: Stores individual guidance points mapped to ripeness stages (`unripe`, `turning`, `ripe`, `overripe`, `any`) and topics (`appearance`, `storage`, `uses`, `defects`).
- `guide_sources`: Authoritative source citations (e.g., USDA Visual Aid, USDA Shipping Point & Market Inspection Instructions).
- `scans`: Stores scan metadata, observations, limitations, and inference timing (images are processed in-memory and not persisted to disk).
- `nutrition_cache`: Stores serialized Fruityvice responses and fetch timestamps.

---

## 4. Development & Verification Commands

All routine workflows are automated in the root `Justfile`:

```bash
# Start backend server with auto-reload on http://127.0.0.1:8000
just dev-backend

# Initialize SQLite database with reviewed USDA banana guidance and sample data
just db-init --samples

# Run the backend test suite (82 automated pytest tests)
just test-backend

# Run the MCP client demo
just mcp-client

# Check formatting and linting (Python + mobile)
just format-check

# Fix formatting and apply linters
just format
```

---

## 5. Configuration Reference (`.env`)

```dotenv
# Backend environment and port
APP_ENV=development
PORT=8000

# Inference mode: 'mock' (instant) or 'model' (calls local LLM)
MODEL_MODE=mock
MODEL_BASE_URL=http://127.0.0.1:11434/v1
MODEL_NAME=qwen3-vl:2b
MODEL_API_KEY=
MODEL_TIMEOUT_SECONDS=120

# SQLite database file path
DATABASE_PATH=backend/data/ripewise.db

# Mobile API URL for Expo dev client
EXPO_PUBLIC_API_URL=http://127.0.0.1:8000
CORS_ORIGINS=["*"]
```
