# RipeWise

[![Release](https://img.shields.io/badge/release-1.0.2-2e7d32)](https://github.com/Lion504/RipeWise/releases/latest)
[![Android](https://img.shields.io/badge/Android-7.0%2B%20%28arm64%29-3ddc84?logo=android&logoColor=white)](#install-on-android)
[![Code licence](https://img.shields.io/badge/code%20licence-MIT-blue)](LICENSE)
[![Model licence](https://img.shields.io/badge/model%20licence-CC%20BY--NC%204.0-lightgrey)](THIRD_PARTY_NOTICES.md)
![Expo SDK](https://img.shields.io/badge/Expo%20SDK-58-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61dafb?logo=react&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776ab?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688?logo=fastapi&logoColor=white)

An Android school project that reads the visible ripeness stage of a banana, apple or tomato from one photo, to help buyers make their own produce-selection decisions.

**Status:** version 1.0.2 is released as a signed Android APK (see [Install on Android](#install-on-android)). The app has three modes. "On-device AI" (named "On this phone" in release 1.0.2) downloads the ripeness model once (813 MB) and then scans on the phone, with no server and no network. "Laptop server" sends the photo to the FastAPI backend in `backend/`, with the model server running on the laptop. "Preview mode" shows sample results. The app covers camera capture with a square crop, the assessment result with a stage scale, a 7-day history with compare, nutrition facts, settings, and light and dark themes; see the [mobile app instructions](mobile/README.md). The FastAPI endpoints, SQLite storage, LangChain tool adapter and MCP server are implemented in `backend/`. What was checked, and what was not, is in [verified results and limitations](docs/TEST_RESULTS.md).

## See it on a phone

A real scan on the phone in "On-device AI" mode, from photo to result, then History and Nutrition. The recording was made before the current design: it shows the mode under its earlier name, "On this phone", and the earlier screens. The photo is of blank paper, so the result is "No supported fruit found". The waiting part of the scan is shown six times faster.

<img src="docs/phone-demo.gif" alt="RipeWise on an Android phone: taking a photo, the on-phone assessment, the result, History and Nutrition" width="260">

## Install on Android

Scan the code, or open the [latest release](https://github.com/Lion504/RipeWise/releases/latest), and download the APK. The release page lists the SHA-256 of the file. While this repository is private, the link only opens for people with access.

<img src="docs/install-qr.png" alt="QR code for the latest RipeWise release on GitHub" width="180">

## Stack

- Android: Expo / React Native and TypeScript, managed with Bun.
- Backend: Python FastAPI, LangChain and SQLite, managed with uv.
- Model serving: local Qwen3.5-0.8B through llama.cpp, with four small ripeness add-ons (see [models/ripeness-addons](models/ripeness-addons/README.md)).
- Experiments: Colab with PyTorch and reusable Python modules.

## Licences

The fine-tuned ripeness model is released under CC BY-NC 4.0, so the model is for non-commercial use only. Credits and licences for the model, the base model, llama.cpp and llama.rn, the datasets, the font and the illustration are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The RipeWise source code is under the [MIT licence](LICENSE). That licence covers the code only, not the model or the datasets.

## Project documents

- [Developer notes and repository map](DEV.md)
- [Model training summary](docs/MODEL_TRAINING.md)
- [Backend architecture and implementation](docs/BACKEND.md)
- [API contract](docs/API.md)
- [Database design](docs/DATABASE.md)
- [Assessment label definitions](docs/ASSESSMENT_LABELS.md)
- [Dataset sources and evaluation method](docs/DATASETS.md)
- [Implementation and testing status](docs/TEST_RESULTS.md)

For Laptop server mode, start the model server with `just model-server` (the model folder is set with `MODEL_DIR`), then run the backend with `MODEL_MODE=model` in `.env`. The default is `mock`, which needs no model.

Run `just` to list the root setup commands. See [dependency setup](DEV.md#dependency-setup) for prerequisites and usage.
