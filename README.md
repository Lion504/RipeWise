# RipeWise

An Android school project that reads the visible ripeness stage of a banana, apple or tomato from one photo, to help buyers make their own produce-selection decisions.

**Status:** the Expo phone app has light and dark themes and covers camera capture with a square crop, the assessment result with a stage scale, a 7-day history with compare, nutrition facts, settings and a sample mode that needs no server. See the [mobile app instructions](mobile/README.md). The FastAPI endpoints, SQLite storage, LangChain tool adapter and MCP server are implemented in `backend/`. With the model server running, a scan names the fruit and grades its ripeness through the add-ons; see [verified results and limitations](docs/TEST_RESULTS.md).

## Install on Android

Scan the code, or open the [latest release](https://github.com/Lion504/RipeWise/releases/latest), and download the APK. The release page lists the SHA-256 of the file. While this repository is private, the link only opens for people with access.

<img src="docs/install-qr.png" alt="QR code for the latest RipeWise release on GitHub" width="180">

## Stack

- Android: Expo / React Native and TypeScript, managed with Bun.
- Backend: Python FastAPI, LangChain and SQLite, managed with uv.
- Model serving: local Qwen3.5-0.8B through llama.cpp, with four small ripeness add-ons (see [models/ripeness-addons](models/ripeness-addons/README.md)).
- Experiments: Colab with PyTorch and reusable Python modules.

## Licences

The fine-tuned ripeness model is released under CC BY-NC 4.0, so it is for non-commercial use only. Credits and licences for the model, the base model, llama.cpp and llama.rn, the datasets, the font and the illustration are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The licence of the RipeWise source code itself has not been chosen yet.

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
