set dotenv-load := true
set dotenv-path := ".env"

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

# Run the MCP client demo: connects to the produce guide server and calls get_produce_guide.
mcp-client:
    uv run --locked --project backend python scripts/mcp_client_demo.py
