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

# Share the app with an iPhone on the same Wi-Fi: starts the model and backend, then shows an Expo Go QR code.
share-iphone:
    #!/usr/bin/env bash
    set -euo pipefail
    ip=$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)
    if [ -z "$ip" ]; then echo "No Wi-Fi address found on en0 or en1: join a Wi-Fi network first." >&2; exit 1; fi
    just db-init >/dev/null  # a new checkout has no scan tables yet
    set -m  # each background job gets its own process group, so only our own jobs are stopped
    pids=()
    cleanup() { trap '' INT TERM; for p in "${pids[@]}"; do kill -TERM -- "-$p" 2>/dev/null || true; done; }
    trap cleanup EXIT
    trap 'exit 130' INT TERM
    # Sample answers (MODEL_MODE=mock) need no model server.
    if [ "${MODEL_MODE:-mock}" = "model" ]; then just model-server >/dev/null 2>&1 & pids+=($!); fi
    just dev-backend >/dev/null 2>&1 & pids+=($!)
    echo "Waiting for the backend at http://$ip:8000 ..."
    for _ in $(seq 1 90); do curl -sf "http://127.0.0.1:8000/health" >/dev/null && break; sleep 1; done
    curl -sf "http://127.0.0.1:8000/health" >/dev/null || { echo "The backend did not start within 90 seconds." >&2; exit 1; }
    echo "Tester: install Expo Go, join the same Wi-Fi as this laptop, and scan the QR code below with the Camera app."
    cd mobile && EXPO_PUBLIC_API_URL="http://$ip:8000" EXPO_PUBLIC_DEFAULT_MODE=api bun run start --go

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
# Serve the base model with the four round 29 add-ons (loaded off) on 127.0.0.1:8090.
model-server:
    (until curl -sf http://127.0.0.1:8090/health >/dev/null; do sleep 1; done; just model-addons-off >/dev/null) &
    llama-server -m {{model_dir}}/Qwen3.5-0.8B-Q4_K_M.gguf --mmproj {{model_dir}}/mmproj-BF16.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/pass1_ep4.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/banana_ep6.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/apple_ep6.gguf \
      --lora {{justfile_directory()}}/models/ripeness-addons/tomato_ep5.gguf \
      --lora-init-without-apply --jinja -c 8192 --alias qwen3.5-0.8b --host 127.0.0.1 --port 8090

# Switch all four add-ons off on a running model-server (run once after it starts).
model-addons-off:
    curl -sf -X POST http://127.0.0.1:8090/lora-adapters -H 'Content-Type: application/json' -d '[{"id":0,"scale":0},{"id":1,"scale":0},{"id":2,"scale":0},{"id":3,"scale":0}]'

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
