# RipeWise

[![Release](https://img.shields.io/badge/release-1.1.1-2e7d32)](https://github.com/Lion504/RipeWise/releases/latest)
[![Android](https://img.shields.io/badge/Android-7.0%2B%20%28arm64%29-3ddc84?logo=android&logoColor=white)](#install-on-android)
[![Code licence](https://img.shields.io/badge/code%20licence-MIT-blue)](LICENSE)
[![Model licence](https://img.shields.io/badge/model%20licence-CC%20BY--NC%204.0-lightgrey)](THIRD_PARTY_NOTICES.md)
![Expo SDK](https://img.shields.io/badge/Expo%20SDK-58-000020?logo=expo&logoColor=white)
![React Native](https://img.shields.io/badge/React%20Native-0.88-61dafb?logo=react&logoColor=black)
![Python](https://img.shields.io/badge/Python-3.12%2B-3776ab?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-backend-009688?logo=fastapi&logoColor=white)

An Android school project that reads the visible ripeness stage of a banana, apple or tomato from one photo, to help buyers make their own produce-selection decisions.

## Status

Version 1.1.1 is released as a signed Android APK (see [Install on Android](#install-on-android)). The app has three modes: **On-device AI** downloads the ripeness model once (813 MB) and then scans on the phone with no network; **Laptop server** sends the photo to the FastAPI backend in `backend/`, which runs the model on the laptop; **Preview** shows sample results. After every scan the app shows recipe ideas for the fruit's ripeness stage, with a short suggestion written by the model (on the phone or on the laptop server) and a recipe screen with a photo. Mode details are in the [phone app guide](mobile/README.md).

## See it on a phone

A real scan of an apple in "On-device AI" mode (version 1.1.0 design): photo, assessment, result with recipe ideas and the suggestion written on the phone, a recipe with its photo, then History and Nutrition.

<img src="docs/phone-demo.gif" alt="RipeWise on an Android phone: taking a photo of an apple, the on-device assessment, the result with recipe ideas and a suggestion, a recipe with its photo, History and Nutrition" width="260">

## How it fits together

<img src="docs/architecture.svg" alt="RipeWise architecture: the phone app's three modes, the laptop backend with SQLite, model server, recipe RAG and MCP server, and the outside services Fruityvice, Hugging Face and GitHub Releases">

## Install on Android

Scan the code with the phone's camera: it starts downloading the newest APK (`RipeWise.apk`, about 119 MB, so use Wi-Fi). Or open the [latest release](https://github.com/Lion504/RipeWise/releases/latest), which lists what is new and the SHA-256 of the file.

The APK comes from outside Google Play, so Android may warn that this type of file can be harmful: choose Download or Keep, then open the file. If Android asks, allow installs from that app (your browser or Files) once and tap Install. If Play Protect warns about an unknown app, choose More details, then Install anyway. You can switch the permission off again afterwards.

The app needs Android 7.0 or later on a 64-bit ARM phone, which most phones are. On first start, On-device AI downloads the 813 MB model, so use Wi-Fi and keep about 1 GB free; "Skip for now" lets you look around first.

<img src="docs/install-qr.png" alt="QR code that downloads the newest RipeWise APK from GitHub" width="180">

## Stack

- Android app: Expo / React Native and TypeScript, managed with Bun (`mobile/`).
- Backend: Python FastAPI, LangChain and SQLite, managed with uv (`backend/`).
- Model: Qwen3.5-0.8B through llama.cpp, with four ripeness add-ons from [Hugging Face](https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora) (see [models/ripeness-addons](models/ripeness-addons/README.md)).
- Experiments: Colab with PyTorch and reusable Python modules (`experiments/`).

## Licences

The fine-tuned ripeness model is released under CC BY-NC 4.0, so it is for non-commercial use only. Credits and licences for the model, the base model, llama.cpp, llama.rn, the datasets, the font and the illustration are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The source code is under the [MIT licence](LICENSE). MIT covers the code only, not the model or the datasets.

## Project documents

- [DEV.md](DEV.md): setup, commands and repository map
- [docs/API.md](docs/API.md): API contract
- [docs/ASSESSMENT_LABELS.md](docs/ASSESSMENT_LABELS.md): ripeness labels and per-fruit stages
- [docs/BACKEND.md](docs/BACKEND.md): backend design
- [docs/DATABASE.md](docs/DATABASE.md): database design
- [docs/MODEL_TRAINING.md](docs/MODEL_TRAINING.md): model training and datasets
- [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md): verified results and limitations
- [docs/IPHONE.md](docs/IPHONE.md): try RipeWise on an iPhone, served from a Mac, Windows or Linux computer

Run `just` to list the commands. Setup and details are in [DEV.md](DEV.md).
