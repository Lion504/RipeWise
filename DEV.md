# RipeWise developer notes

Repository layout and development conventions. See [README](README.md) for project instructions and [PLAN](docs/PLAN.md) for architecture and workflow.

## Repository map

```text
RipeWise/
├── .github/workflows/
│   └── checks.yml        Formatting and dependency checks
├── backend/
│   ├── app/              Python API and model integration
│   ├── tests/            backend tests
│   ├── data/             local SQLite database
│   ├── pyproject.toml    API and test dependencies
│   ├── uv.lock           Resolved backend dependencies
│   └── .python-version   Python version for uv
├── mobile/
│   ├── src/              Android interface
│   ├── package.json      Frontend dependencies
│   └── bun.lock          Resolved frontend dependencies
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
│   ├── PLAN.md
│   ├── DATASETS.md
│   └── TEST_RESULTS.md
├── README.md
├── DEV.md
├── Justfile              Root dependency setup commands
├── .env.example         Shared configuration template
├── ruff.toml            Python formatting and lint rules
├── .prettierrc.json      Mobile formatting rules
├── .prettierignore       Generated mobile files
├── .editorconfig
└── .gitignore
```

## Dependencies

Bun manages `mobile/package.json`; uv manages the separate Python projects in `backend/` and `experiments/`. Both Python environments select Python 3.12. Dependencies use `>=` minimums; mobile packages also have upper bounds to keep the Expo SDK release family compatible.

| Project     | Included dependencies                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Backend     | FastAPI, Uvicorn, HTTPX, Pillow, pydantic-settings, python-multipart, LangChain, langchain-openai; pytest and Ruff in the dev group |
| Experiments | PyTorch, Transformers, Accelerate, Pillow, HTTPX, scikit-learn, ipykernel; PEFT in the optional `training` extra                    |
| Mobile      | Expo, Expo Camera, React, React Native; TypeScript, React types and Prettier for development                                        |

SQLite is built into Python. llama.cpp is a separate executable. MCP, RAG and native phone inference packages will be added with their features.

## Dependency setup

Install [Just](https://just.systems/man/en/installation.html), uv and Bun first. On macOS, Just is available through `brew install just`. From the repository root:

```sh
just                    # List commands
just setup-backend
just setup-mobile
just setup-experiments  # Model evaluation and notebooks
just setup-training     # Experiments plus optional PEFT
```

The root `Justfile` coordinates commands; each project retains its own dependency manifest, environment and lockfile. Run only the setup commands needed for the current work. Application and test commands will be added when their entry points exist.

Setup commands use `uv sync --locked` and `bun install --frozen-lockfile`. Each project has a generated lockfile; commit it alongside its manifest. Lockfiles reproduce resolved package versions but do not guarantee application behavior or GPU compatibility. Application entry points are not implemented yet.

To intentionally update dependencies, run `uv lock --upgrade --project backend`, `uv lock --upgrade --project experiments`, or `bun update` inside `mobile/`, then review the lockfile changes and run local checks.

Check GPU/PyTorch compatibility in Colab before installing the experiment environment. When initializing the mobile app, run `bunx expo install --check` and resolve any SDK compatibility issues after dependency changes. See the [uv project guide](https://docs.astral.sh/uv/guides/projects/) and [Expo CLI dependency checks](https://docs.expo.dev/more/expo-cli/).

## Local formatting

After backend/mobile setup:

```sh
just format-check  # Check Python formatting/lint and mobile JS/TS/JSON
just format        # Apply formatting and Python import fixes
```

Ruff covers backend, experiments, scripts and notebooks using the backend development environment. Prettier covers the mobile project. The `Checks` GitHub Actions workflow runs the same formatting rules on pushes and pull requests, validates both Python lockfiles, and installs mobile dependencies with the frozen lockfile.

## Development conventions

- Follow the implementation sequence in [PLAN](docs/PLAN.md); local sprint backlogs provide acceptance criteria.
- Keep private settings, datasets, generated outputs and model weights out of Git.
- Record executed checks and measured results in [TEST_RESULTS](docs/TEST_RESULTS.md).
