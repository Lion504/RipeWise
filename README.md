# RipeWise

A banana-first Android school project helping buyers compare visible ripeness and condition and make their own produce-selection decisions.

**Status:** the Expo phone UI supports camera capture, local sample previews, history, facts and settings. See the [mobile app instructions](mobile/README.md). The FastAPI endpoints, SQLite storage, LangChain tool adapter and MCP server are implemented in `backend/`. Physical phone-to-backend mock-mode, SQLite and nutrition-provider flows passed. Local model assessment remains unready after invalid output and visible recognition errors; see [verified results and limitations](docs/TEST_RESULTS.md).

## Planned stack

- Android: Expo / React Native and TypeScript, managed with Bun.
- Backend: Python FastAPI, LangChain and SQLite, managed with uv.
- Model serving: local Qwen3.5-0.8B through llama.cpp, with four small ripeness add-ons (see [models/ripeness-addons](models/ripeness-addons/README.md)).
- Experiments: Colab with PyTorch and reusable Python modules.

## Project documents

- [Developer notes and repository map](DEV.md)
- [Model training summary](docs/MODEL_TRAINING.md)
- [Backend architecture and implementation](docs/BACKEND.md)
- [API contract](docs/API.md)
- [Database design](docs/DATABASE.md)
- [Assessment label definitions](docs/ASSESSMENT_LABELS.md)
- [Dataset sources and evaluation method](docs/DATASETS.md)
- [Implementation and testing status](docs/TEST_RESULTS.md)

To scan with the model, start the model server with `just model-server` (the model folder is set with `MODEL_DIR`), then run the backend with `MODEL_MODE=model` in `.env`. The default is `mock`, which needs no model.

Run `just` to list the root setup commands. See [dependency setup](DEV.md#dependency-setup) for prerequisites and usage.
