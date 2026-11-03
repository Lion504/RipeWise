# Implementation and testing status

Last updated: 3 November 2026.

## What runs now

- **Backend:** FastAPI with photo upload, scan history, guide and nutrition endpoints (`docs/BACKEND.md`).
- **Model:** local Qwen3.5-0.8B (Q4_K_M with its vision file) served by llama.cpp on the laptop, connected through LangChain with the `get_produce_guide` and `get_scan_history` tools.
- **External API:** Fruityvice nutrition facts with a SQLite cache.
- **Android app:** built on `feature/mobile-ui`, not yet tested together with the backend.

## Software checks

The backend test suite runs in CI on every push. On 3 November 2026 it reported 114 passed. These tests use mock or fake models, so they check the code, not the model's answers.

## Assistant evaluation

See [SPRINT_1_EVALUATION](SPRINT_1_EVALUATION.md). On the local model, 7 scenarios gave 3 pass, 2 partial and 2 fail. The tools and backend work, but the 0.8B model often breaks the required JSON format or adds tool filters nobody asked for, and each answer takes about 16–37 seconds on CPU. Photo runs are recorded in `data/evaluation.csv`.

## Not tested yet

- Physical phone to laptop test.
- Model accuracy on labelled dataset photos (BananaImageBD). Only two hand-picked photos have been tested, so there are no accuracy claims.
