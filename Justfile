set dotenv-load := true
set dotenv-path := ".env"
# On Windows, recipes run in cmd.exe, which needs no extra install.
set windows-shell := ["cmd.exe", "/c"]

# The model release on Hugging Face that the laptop server uses (the same commit the
# phone app downloads, mobile/src/onPhone/manifest.ts).
model_repo := "timo6677/qwen3.5-0.8b-fruit-ripeness-lora"
model_revision := "aca54ebe8b75a2209fb956e097c9e76d5794ff43"
# The model, iPhone and .env commands run this script, so they work the same on macOS, Windows and Linux.
# `just model-download` fills MODEL_DIR (default models/ripewise-model/) with base/ and addons/.
tools := "uv run --locked --project backend python scripts/ripewise_tools.py"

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
# `just share-iphone --tunnel` goes over the internet, for a Wi-Fi that keeps devices apart.
share-iphone *args:
    {{tools}} share-iphone {{args}}

# Create .env from .env.example if needed and switch it to the real model (MODEL_MODE=model).
use-model:
    {{tools}} use-model

# Sign in to Expo with the same account as Expo Go on the iPhone.
expo-login *args:
    cd mobile && npx expo login {{args}}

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
    {{tools}} model-download {{model_repo}} {{model_revision}}

# Add-on ids follow the --lora order: 0 fruit naming, 1 banana, 2 apple, 3 tomato.
# Once the server answers /health the add-ons are switched off, so a request without
# a "lora" field runs the plain model.
# Serve the base model with the four add-ons (loaded off) on 127.0.0.1:8090.
model-server:
    {{tools}} model-server

# Switch all four add-ons off on a running model-server.
model-addons-off:
    {{tools}} addons-off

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
