set dotenv-load := true
set dotenv-path := ".env"

# Folder with Qwen3.5-0.8B-Q4_K_M.gguf and mmproj-BF16.gguf (set MODEL_DIR in .env to use another folder).
model_dir := env_var_or_default("MODEL_DIR", justfile_directory() / "models/qwen3.5-0.8b-addons-r29")

# List available commands without installing anything.
default:
    @just --list

# Install backend dependencies and development tools.
setup-backend:
    uv sync --locked --project backend

# Install Android interface dependencies.
setup-mobile:
    cd mobile && bun install --frozen-lockfile

# Run the phone UI; root public environment settings are loaded by Just.
mobile-start *args:
    cd mobile && bun run start {{args}}

# Build and install the local Android development app.
mobile-android *args:
    cd mobile && bun run android {{args}}

# Run the browser UI preview.
mobile-web *args:
    cd mobile && bun run web {{args}}

# Check the mobile application and its API/preview contracts.
test-mobile:
    cd mobile && bun run typecheck && bun run test

# Install model evaluation and notebook dependencies.
setup-experiments:
    uv sync --locked --project experiments

# Install experiment dependencies including optional fine-tuning tools.
setup-training:
    uv sync --locked --project experiments --extra training

# Create or update the SQLite database; pass --samples to load mock demo history.
db-init *args:
    cd backend && uv run --locked python -m app.db {{args}}

# Run the FastAPI development server.
dev-backend:
    cd backend && uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Add-on ids follow the --lora order: 0 fruit naming, 1 banana, 2 apple, 3 tomato.
# A background job waits for /health, then runs model-addons-off, so a request
# without a "lora" field runs the plain model.
# Serve the base model with the four round 29 add-ons (loaded off) on 127.0.0.1:8080.
model-server:
    (until curl -sf http://127.0.0.1:8080/health >/dev/null; do sleep 1; done; just model-addons-off >/dev/null) &
    llama-server -m {{model_dir}}/Qwen3.5-0.8B-Q4_K_M.gguf --mmproj {{model_dir}}/mmproj-BF16.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/pass1_ep4.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/banana_ep6.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/apple_ep6.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/tomato_ep5.gguf \
      --lora-init-without-apply --jinja -c 8192 --alias qwen3.5-0.8b --host 127.0.0.1 --port 8080

# Switch all four add-ons off on a running model-server (run once after it starts).
model-addons-off:
    curl -sf -X POST http://127.0.0.1:8080/lora-adapters -H 'Content-Type: application/json' -d '[{"id":0,"scale":0},{"id":1,"scale":0},{"id":2,"scale":0},{"id":3,"scale":0}]'

# Run backend tests.
test-backend:
    cd backend && uv run --locked pytest

# Check Python formatting/imports and mobile formatting locally.
format-check:
    uv run --locked --project backend ruff format --check backend experiments scripts notebooks
    uv run --locked --project backend ruff check backend experiments scripts notebooks
    cd mobile && bun run --bun format:check

# Apply Python formatting/import fixes and mobile formatting.
format:
    uv run --locked --project backend ruff check --fix backend experiments scripts notebooks
    uv run --locked --project backend ruff format backend experiments scripts notebooks
    cd mobile && bun run --bun format

# Run the MCP client demo: connects to the MCP server and calls its guide and history tools.
mcp-client:
    uv run --locked --project backend python scripts/mcp_client_demo.py
