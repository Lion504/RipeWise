# RipeWise

A banana-first Android school project helping buyers compare visible ripeness and condition and make their own produce-selection decisions.

**Status:** the Expo phone UI supports camera capture, local sample previews, history, facts and settings. See the [mobile app instructions](mobile/README.md). The FastAPI endpoints, SQLite storage, LangChain tool adapter and MCP server are implemented in `backend/`. Physical phone-to-backend mock-mode, SQLite and nutrition-provider flows passed. Local model assessment remains unready after invalid output and visible recognition errors; see [verified results and limitations](docs/TEST_RESULTS.md).

## Planned stack

- Android: Expo / React Native and TypeScript, managed with Bun.
- Backend: Python FastAPI, LangChain and SQLite, managed with uv.
- Model serving: local Qwen through llama.cpp.
- Experiments: Colab with PyTorch and reusable Python modules.

## Project documents

- [Project plan and architecture](docs/PLAN.md)
- [Developer notes and repository map](DEV.md)
- [Backend architecture and implementation](docs/BACKEND.md)
- [API contract](docs/API.md)
- [Database design](docs/DATABASE.md)
- [Banana label definitions](docs/BANANA_LABELS.md)
- [Dataset sources and evaluation method](docs/DATASETS.md)
- [Implementation and testing status](docs/TEST_RESULTS.md)
- [Sprint 1 evaluation](docs/SPRINT_1_EVALUATION.md)
- [Sprint 2 evaluation](docs/SPRINT_2_EVALUATION.md): text assistant reruns and MCP scenarios, with traces in `evaluation/traces/sprint2/`

Run `just` to list the root setup commands. See [dependency setup](DEV.md#dependency-setup) for prerequisites and usage.
