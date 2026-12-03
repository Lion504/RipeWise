# RipeWise developer notes

Repository layout and development conventions. See [README](README.md) for project instructions.

## Repository map

```text
RipeWise/
├── .github/workflows/
│   └── checks.yml        Formatting, dependencies and mobile type/contract checks
├── backend/
│   ├── app/              HTTP API, SQLite layer and model-facing database tools
│   ├── tests/            backend tests
│   ├── data/             local SQLite database
│   ├── pyproject.toml    API and test dependencies
│   ├── uv.lock           Resolved backend dependencies
│   └── .python-version   Python version for uv
├── mobile/
│   ├── index.ts          Expo entry point
│   ├── App.tsx           App controller and navigation
│   ├── app.json          Expo and Android configuration
│   ├── assets/           App icon and illustration
│   ├── plugins/          Local Android HTTP configuration
│   ├── src/              Screens, API contracts/services and preview storage
│   ├── tests/            Contract, service and persistence checks
│   ├── package.json      Frontend dependencies
│   ├── bun.lock          Resolved frontend dependencies
│   └── README.md         Phone UI setup, modes and build limitations
├── experiments/
│   ├── outputs/          model experiment results
│   ├── pyproject.toml    Evaluation and optional training dependencies
│   ├── uv.lock           Resolved experiment dependencies
│   └── .python-version   Python version for uv
├── notebooks/            Colab notebooks
├── scripts/              development utilities
├── data/
│   ├── raw/              original datasets and photographs
│   ├── processed/        prepared datasets
│   ├── datasets.csv      Dataset source register
│   ├── labels.csv        Empty annotation template
│   ├── evaluation.csv    Empty model evaluation template
│   └── README.md         Dataset usage notes
├── evaluation/
│   ├── results/          test results
│   └── README.md         Evaluation plan
├── models/               local model weights
├── docs/
│   ├── API.md
│   ├── DATABASE.md
│   ├── ASSESSMENT_LABELS.md
│   ├── DATASETS.md
│   ├── MODEL_TRAINING.md
│   └── TEST_RESULTS.md
├── README.md
├── DEV.md
├── Justfile              Setup, development and verification commands
├── .env.example         Shared configuration template
├── ruff.toml            Python formatting and lint rules
├── .prettierrc.json      Mobile formatting rules
├── .prettierignore       Generated mobile files
├── .editorconfig
└── .gitignore
```

## Dependencies

Bun manages `mobile/package.json`; uv manages the separate Python projects in `backend/` and `experiments/`. Both Python environments select Python 3.12. Dependencies use `>=` minimums with mobile compatibility bounds. React is pinned to the exact version required by the selected Expo SDK.

| Project     | Included dependencies                                                                                                                                               |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Backend     | FastAPI, Uvicorn, HTTPX, Pillow, pydantic-settings, python-multipart, LangChain, langchain-openai; pytest and Ruff in the dev group                                 |
| Experiments | PyTorch, Transformers, Accelerate, Pillow, HTTPX, ipykernel; PEFT in the optional `training` extra                                                                  |
| Mobile      | Expo, Expo Camera, React Native, React Navigation, safe areas, SVG and local settings/preview storage; React Native Web for browser review; TypeScript and Prettier |

SQLite is built into Python. llama.cpp is a separate executable; the backend already includes an MCP guide interface. Experiments/training and native phone inference are separate from ordinary backend/mobile setup.

## Dependency setup

Install [Just](https://just.systems/man/en/installation.html), uv and Bun first. Expo development also requires Node.js 24.x (at least 24.3.0), as declared in `mobile/package.json`. On macOS, Just is available through `brew install just`. From the repository root:

```sh
just                    # List commands
just setup-backend
just setup-mobile
just setup-experiments  # Model evaluation and notebooks
just setup-training     # Experiments plus optional PEFT
```

### Shared macOS and Windows setup

Use Python 3.12, Bun 1.4.4 and uv 0.10.4 to match the current CI tool versions. The mobile project separately requires Node.js 24.x (at least 24.3.0 and below 25); CI does not pin a Node version. Install Just on each machine. On macOS use the normal terminal; on Windows use Git Bash with `sh` available for the existing Just recipes. Just defaults to `sh` on Windows as well, and the recipes contain `&&`; these instructions do not assume Windows PowerShell 5 can execute them. See the [Just shell documentation](https://just.systems/man/en/shell.html).

From the repository root, copy the shared template once, keeping each machine's values private:

```sh
if [ ! -e .env ]; then cp .env.example .env; fi
just setup-backend
just setup-mobile
```

Do not overwrite an existing `.env`. Set `DATABASE_PATH` to a local database and `EXPO_PUBLIC_API_URL` to the backend laptop's current LAN address. Start with `MODEL_MODE=mock`; enable model mode only after separately verifying that machine's model endpoint, alias, matching vision component and runtime. The model endpoint normally stays on laptop loopback; the phone API URL uses the laptop LAN address. Permit the backend port only on the intended trusted network using that OS's firewall settings, then verify health from the phone. Never disable the firewall as a setup shortcut or place secrets in `EXPO_PUBLIC_` settings.

Share source and the committed lockfiles. Recreate `.venv`, `node_modules`, native Android output and caches locally; do not copy them between operating systems. Keep `.env`, SQLite history, model weights/binaries and Android `local.properties` machine-local and outside Git. Only install experiments or training dependencies when working on those features. Record actual hardware and model/runtime revisions when evaluating; a shared model alias does not imply identical performance or outputs.

Native Android setup and build acceptance must be qualified separately on each host. Configure local JDK/Android SDK paths rather than copying another machine’s shell profile or generated native output. Windows native execution has not been verified.

The root `Justfile` coordinates commands; each project retains its own dependency manifest, environment and lockfile. Run only the setup commands needed for the current work. After `just setup-backend`, `just db-init` creates the local SQLite database (`--samples` adds mock demo history) and `just test-backend` runs the backend tests; see [database implementation](docs/DATABASE.md#implementation-locations).

Setup commands use `uv sync --locked` and `bun install --frozen-lockfile`. Each project has a generated lockfile; commit it alongside its manifest. Lockfiles reproduce resolved package versions but do not guarantee application behavior or GPU compatibility. The mobile entry point is `mobile/index.ts`; see [phone UI setup and modes](mobile/README.md). The backend HTTP entry point is `app.main:app`; `just dev-backend` serves the API. The model assistant is available through `uv run python -m app.model` from `backend/`. See [verified integration results and limitations](docs/TEST_RESULTS.md).

To try the app on an iPhone, run `just share-iphone` on the laptop (LAN only; needs `.env`, the model and `just setup-mobile`). The tester installs Expo Go, joins the same Wi-Fi and scans the QR code with the Camera app; scans run on the laptop. The on-device model does not run in Expo Go. Step-by-step instructions for a first-time tester are in [Try RipeWise on your iPhone](docs/IPHONE.md).

For the phone UI, `just mobile-web` starts the browser preview, `just mobile-android` builds the local development app and `just test-mobile` checks TypeScript and API/preview contracts. Just loads the root public environment settings before these commands. Native Android builds require the listed JDK/SDK toolchain and the standard Node-based Expo CLI; see [Android setup](mobile/README.md#run-locally).

Check GPU/PyTorch compatibility in Colab before installing the experiment environment. After mobile dependency changes, run `bun --bun node_modules/expo/bin/cli install --check` inside `mobile/` to verify Expo compatibility. See the [uv project guide](https://docs.astral.sh/uv/guides/projects/) and [Expo CLI dependency checks](https://docs.expo.dev/more/expo-cli/).

## Team contribution workflow

1. Start a focused branch from current `main`, using a descriptive name such as `feature/banana-upload` or `fix/image-validation`.
2. Follow the [API contract](docs/API.md), [database design](docs/DATABASE.md) and [assessment labels](docs/ASSESSMENT_LABELS.md). Update the relevant document in the same change if a shared interface changes.
3. Run local checks below and any tests relevant to the change. Record actual evaluation evidence in [TEST_RESULTS](docs/TEST_RESULTS.md).
4. Open a pull request explaining the change, validation and remaining limitations. Review the diff for secrets, datasets, model weights and generated outputs.
5. Merge after team review and a passing **Formatting and dependencies** check. GitHub enforces this only when configured as a required branch check.

### Local checks

After backend/mobile setup:

```sh
just format-check  # Python formatting/lint and mobile JS/TS/JSON
just test-mobile   # TypeScript and API/preview contract checks
just format        # Apply formatting and Python import fixes
uv lock --check --project backend
uv lock --check --project experiments
```

Ruff covers backend, experiments, scripts and notebooks; Prettier covers mobile. `just setup-mobile` verifies its frozen lockfile. The `Checks` workflow repeats formatting, lockfile, mobile TypeScript/contract tests and Expo compatibility checks on pushes and pull requests. Formatting runs through Bun locally and in CI; both mobile formatting scripts load the root ignore file. Android builds and device checks run separately.

### Dependency changes

Add Python packages with `uv add --project backend PACKAGE` or `uv add --project experiments PACKAGE`; add mobile packages with `bun add PACKAGE` inside `mobile/`. Preserve our version-range policy and check Expo compatibility for native packages.

For intentional upgrades, use `uv lock --upgrade --project backend`, `uv lock --upgrade --project experiments`, or `bun update` inside `mobile/`. Commit the affected manifest and generated lockfile together, review transitive changes and rerun local checks.
