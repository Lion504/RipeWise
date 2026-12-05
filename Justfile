set dotenv-load := true
set dotenv-path := ".env"

# The model release on Hugging Face that the laptop server uses (the same commit the
# phone app downloads, mobile/src/onPhone/manifest.ts).
model_repo := "timo6677/qwen3.5-0.8b-fruit-ripeness-lora"
model_revision := "aca54ebe8b75a2209fb956e097c9e76d5794ff43"
# Folder that `just model-download` fills with base/ and addons/ (set MODEL_DIR in .env to use another folder).
model_dir := env_var_or_default("MODEL_DIR", justfile_directory() / "models/ripewise-model")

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
    if [ "${MODEL_MODE:-mock}" = "model" ]; then
      if [ ! -f "{{model_dir}}/addons/fruit_naming.gguf" ] || [ ! -f "{{model_dir}}/base/Qwen3.5-0.8B-Q4_K_M.gguf" ]; then
        echo "The model is not in {{model_dir}}: run just model-download first." >&2; exit 1
      fi
      just model-server >/dev/null 2>&1 & pids+=($!)
    fi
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

# Files that are already there and correct are kept; every file's SHA-256 is checked.
# Download the model release (about 813 MB) from Hugging Face into MODEL_DIR.
model-download:
    #!/usr/bin/env bash
    set -euo pipefail
    base="https://huggingface.co/{{model_repo}}/resolve/{{model_revision}}"
    for part in base addons; do
      mkdir -p "{{model_dir}}/$part"
      curl -fsSL "$base/$part/SHA256SUMS" -o "{{model_dir}}/$part/SHA256SUMS"
    done
    # A MODEL_DIR set up before December 2026 held the two base files directly:
    # move them into base/ (they are checked below like any other file).
    for name in Qwen3.5-0.8B-Q4_K_M.gguf mmproj-BF16.gguf; do
      if [ -f "{{model_dir}}/$name" ] && [ ! -f "{{model_dir}}/base/$name" ]; then
        mv "{{model_dir}}/$name" "{{model_dir}}/base/$name"; echo "moved $name into base/"
      fi
    done
    for file in base/Qwen3.5-0.8B-Q4_K_M.gguf base/mmproj-BF16.gguf addons/fruit_naming.gguf \
        addons/banana_stage.gguf addons/apple_stage.gguf addons/tomato_stage.gguf; do
      dir="{{model_dir}}/$(dirname "$file")"; name="$(basename "$file")"
      if [ -f "$dir/$name" ] && (cd "$dir" && grep " $name\$" SHA256SUMS | shasum -a 256 -c --status -); then
        echo "ok   $file"; continue
      fi
      echo "get  $file"
      curl -fL --retry 3 --progress-bar -o "$dir/$name" "$base/$file"
    done
    for part in base addons; do (cd "{{model_dir}}/$part" && shasum -a 256 -c SHA256SUMS); done

# Add-on ids follow the --lora order: 0 fruit naming, 1 banana, 2 apple, 3 tomato.
# A background job waits for /health, then runs model-addons-off, so a request
# without a "lora" field runs the plain model.
# Serve the base model with the four add-ons (loaded off) on 127.0.0.1:8090.
model-server:
    (until curl -sf http://127.0.0.1:8090/health >/dev/null; do sleep 1; done; just model-addons-off >/dev/null) &
    llama-server -m "{{model_dir}}/base/Qwen3.5-0.8B-Q4_K_M.gguf" --mmproj "{{model_dir}}/base/mmproj-BF16.gguf" \
      --lora "{{model_dir}}/addons/fruit_naming.gguf" \
      --lora "{{model_dir}}/addons/banana_stage.gguf" \
      --lora "{{model_dir}}/addons/apple_stage.gguf" \
      --lora "{{model_dir}}/addons/tomato_stage.gguf" \
      --lora-init-without-apply --jinja -c 8192 -np 1 --alias qwen3.5-0.8b --host 127.0.0.1 --port 8090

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
