# RipeWise developer notes

Setup, commands and layout. For the project overview, see the [README](README.md).

## Repository map

| Path | Contents |
| --- | --- |
| `backend/` | FastAPI API, SQLite layer, model tools and tests (uv project) |
| `mobile/` | Expo / React Native Android app and browser preview (Bun project); see [phone app guide](mobile/README.md) |
| `experiments/` | Model evaluation and LoRA training code (uv project) |
| `models/ripeness-addons/` | How the four ripeness add-ons are downloaded and served; the model files come from Hugging Face |
| `data/`, `notebooks/`, `scripts/`, `docs/` | Datasets and recipes; Colab notebooks; development utilities; project documents |
| `evaluation/results/` | Local evaluation output (git-ignored) |
| `.github/workflows/checks.yml` | The "Formatting and dependencies" GitHub check |
| `Justfile`, `.env.example` | Commands; settings template |

## Dependencies

Backend and experiments use uv; the phone app uses Bun. Each project keeps its own manifest and lockfile. Dependencies use `>=` minimums, and React matches the exact version the Expo SDK requires.

| Project | Main dependencies |
| --- | --- |
| Backend | FastAPI, Uvicorn, HTTPX, Pillow, pydantic-settings, LangChain; pytest and Ruff (dev) |
| Experiments | PyTorch, Transformers, Accelerate; PEFT in the `training` extra |
| Mobile | Expo, React Native, React Navigation, React Native Web, TypeScript, Prettier |

## Dependency setup

Install [Just](https://just.systems/man/en/installation.html) (macOS: `brew install just`; Windows and Linux: see [the iPhone guide](docs/IPHONE.md#2-on-the-computer-once)), [uv](https://docs.astral.sh/uv/) (CI uses 0.10.4) and [Bun](https://bun.sh) (CI uses 1.4.4). Expo needs Node.js 24.3.0 or later, below 25 (see `engines` in `mobile/package.json`). Model laptop server mode needs llama.cpp (`llama-server`). Python 3.12 is set in each Python project.

```sh
just setup-backend
just setup-mobile
just setup-experiments  # model evaluation; check GPU/PyTorch compatibility in Colab first
just setup-training     # experiments plus optional PEFT
```

Copy the settings template once. Do not overwrite an existing `.env`. Then create the database; `--samples` adds demo history:

```sh
cp .env.example .env
just db-init
```

Set `EXPO_PUBLIC_API_URL` to the laptop's LAN address. Never put secrets in `EXPO_PUBLIC_` values.

Machine setup:

- macOS and Linux: use a normal terminal. Windows: use PowerShell; the Justfile runs its recipes in `cmd.exe` and needs no Git Bash. The iPhone path (`just share-iphone`) has been tested on macOS and Linux, not yet on Windows.
- Keep `.env`, the database, model files and build output on each machine. Share source and lockfiles only.
- Open port 8000 only on a trusted network. Never disable the firewall.

## Run

```sh
just dev-backend        # API on port 8000
just mobile-web         # phone UI in the browser
just mobile-android     # build and install the development app
just test-mobile        # TypeScript and API/preview contract checks
```

- Entry point: `app.main:app`. `uv run python -m app.model "question"` (from `backend/`) asks the text assistant; see [BACKEND](docs/BACKEND.md#mcp-tools).
- Laptop server mode: run `just model-download` once (about 813 MB into `MODEL_DIR`, default `models/ripewise-model/`), then `just model-server` (listens on 127.0.0.1:8090), and set `MODEL_MODE=model`. A `MODEL_DIR` set up before December 2026 also works: `just model-download` moves its two base files into `base/` and downloads only the add-ons. The default `MODEL_MODE=mock` needs no model.
- `python3 scripts/export_mobile_data.py` rebuilds `mobile/src/data/bundled.json` (latest guides and nutrition facts) from `backend/data/ripewise.db`.
- `just` loads `.env` for its commands; commands run directly in `mobile/` do not.
- iPhone (from macOS, Windows or Linux): `just share-iphone` serves the backend and a QR code on the local network only; `just share-iphone --tunnel` serves them through two public Cloudflare quick tunnels, for a Wi-Fi that keeps devices apart. Scans run on the laptop, and the on-device model does not run in Expo Go. Steps: [Try RipeWise on your iPhone](docs/IPHONE.md).

## Local checks

```sh
just format-check   # Ruff (Python), Prettier (mobile)
just test-mobile
just test-backend
just format         # applies formatting and Python import fixes
uv lock --check --project backend
uv lock --check --project experiments
```

The `Checks` workflow repeats these and also checks Expo compatibility.

## Contributing

1. Branch from current `main`, for example `feature/banana-upload`.
2. Follow the [API contract](docs/API.md) and [database design](docs/DATABASE.md). Update them in the same change when a shared interface changes.
3. Run the local checks and the tests for your change. Record evaluation evidence, with hardware and model/runtime revisions, in [TEST_RESULTS](docs/TEST_RESULTS.md).
4. Open a pull request with the change, validation and limitations. Check the diff for secrets, datasets, model weights and generated outputs.
5. Merge after team review and passing checks: the GitHub **Formatting and dependencies** check and the local Jenkins job, which runs the same checks on a full clone.

## Dependency changes

- Add packages with `uv add --project backend PACKAGE` (or `experiments`), or `bun add PACKAGE` inside `mobile/`. Check Expo compatibility for native packages.
- Upgrade with `uv lock --upgrade --project backend` or `bun update` inside `mobile/`. Commit each manifest with its lockfile.
- After mobile dependency changes, run `bun --bun node_modules/expo/bin/cli install --check` inside `mobile/`.
