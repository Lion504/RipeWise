# RipeWise developer notes

This repository currently contains planning documents, reference data, empty evaluation templates and folder structure only. All implementation is deferred.

## Repository map

```text
RipeWise/
├── backend/
│   ├── app/              Future Python API and model integration
│   ├── tests/            Future backend tests
│   └── data/             Future local SQLite database
├── mobile/
│   └── src/              Future Android interface
├── experiments/
│   └── outputs/          Future model experiment results
├── notebooks/            Future Colab notebooks
├── scripts/              Future development utilities
├── data/
│   ├── raw/              Future original datasets and photographs
│   ├── processed/        Future prepared datasets
│   ├── datasets.csv      Dataset source register
│   ├── labels.csv        Empty annotation template
│   ├── evaluation.csv    Empty model evaluation template
│   └── README.md         Data collection notes
├── evaluation/
│   ├── results/          Future test results
│   ├── test-cases.csv    Planned manual acceptance cases
│   └── README.md         Evaluation plan
├── models/               Future local model weights
├── docs/
│   ├── sprints/
│   │   ├── SPRINT_1.md
│   │   ├── SPRINT_2.md
│   │   └── SPRINT_3.md
│   ├── PLAN.md
│   ├── DATASETS.md
│   └── TEST_RESULTS.md
├── README.md
├── DEV.md
├── .editorconfig
└── .gitignore
```

Empty directories contain only `.gitkeep` so Git preserves their structure.

## Plan-to-folder mapping

| Planned responsibility | Folder |
|---|---|
| Android camera, preview, results and history interface | `mobile/src/` |
| Python API, Qwen adapter, stored-data tools and external API integration | `backend/app/` |
| SQLite database | `backend/data/` |
| Backend automated tests | `backend/tests/` |
| Reusable model experiments and later training | `experiments/` |
| Experiment outputs | `experiments/outputs/` |
| Colab notebooks importing experiment modules | `notebooks/` |
| Dataset originals and prepared splits | `data/raw/`, `data/processed/` |
| Evaluation cases and recorded results | `evaluation/`, `evaluation/results/` |
| Downloaded local model weights | `models/` |
| Development and setup utilities | `scripts/` |
| Sprint backlogs | `docs/sprints/` |

This structure covers the original plan. Keep implementation folders empty for now. Dependency manifests and lockfiles from the runnable version are deferred until implementation; do not add empty, invalid manifests or generated dependency folders just to fill the tree.


## Planned dependencies

Add dependencies when implementing the corresponding feature:

| Area | Planned packages/tools |
|---|---|
| Android | Bun, Node.js, Expo, React Native, TypeScript, Expo Camera |
| Backend | Python, FastAPI, Uvicorn, HTTPX, Pillow, configuration validation; built-in sqlite3 |
| Tests | pytest and appropriate Android checks |
| Colab experiments | Transformers, PyTorch and experiment-specific packages |
| Later course integrations | LangChain, MCP and retrieval components only when needed |

There are no dependency manifests, lockfiles or installed environments yet. Create these and document working commands as implementation begins.

## Development approach

1. Follow [Sprint 1](docs/sprints/SPRINT_1.md) to implement the first camera-to-result flow.
2. Keep reusable Python source separate from Colab experiment presentation; notebooks should import source rather than overwrite application files.
3. Distinguish mock demonstrations, real model inference, software checks and measured prediction accuracy.
4. Record actual results only after running the corresponding tests.
5. Keep private settings, downloaded datasets, generated outputs and model weights out of Git.

The architecture and API choices in [the plan](docs/PLAN.md) are proposals, not implemented features. Phone hardware, model runtime, review dates and final performance targets remain to be confirmed.
