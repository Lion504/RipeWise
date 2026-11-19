# Qwen3.5-0.8B ripeness tuning experiments

Scripts for the final training method (round 29): two-pass add-ons. Pass 1 names the fruit; pass 2 reads the ripeness stage with a small LoRA adapter per fruit. The chosen add-ons are in `models/ripeness-addons/`.

- `v6_common.py`, `lora_common_v6.py`: prompts, answer schemas and the LoRA target layers
- `common.py`, `produce_common.py`, `paths.py`: shared prompt, stage lists, image preparation and paths
- `data_v5.py`: background-photo helpers used by the manifest builders
- `build_manifests.py`, `build_val_v6.py`: image lists for the test and validation sets
- `train_lora_v6.py`, `lora_convert_v6.py`: train an adapter and convert it to GGUF
- `select_v6.sh`, `score_stage_v6.py`, `pass1_v6.py`: score every epoch and pick one
- `final_v6.py`, `stepA_v6.py`: end-to-end test and adapter-switching check

The apple and tomato training crops come from the scripts in `../produce/` (`prep_apple_mendeley.py`, `prep_apple_hard.py`, `prep_tomato_openfield.py`, `prep_tomato_tight.py`). Banana photos are read straight from BananaImageBD through `splits.csv`. `splits.csv`, the `manifests/r3_*.json` lists, the banana hard-case sets and `manifests_v6/app_scan_format.json` are inputs kept in the training folder, not made by scripts here.

## Environment variables

All paths are resolved in `paths.py`.

| Variable | Meaning | Default |
| --- | --- | --- |
| `RIPEWISE_TRAINING_DIR` | data and output root | `<repo>/models/training` |
| `RIPEWISE_BANANA_DATASET` | the BananaImageBD folder; the path prefix in `splits.csv` is remapped to it | the folder at the repo root |
| `RIPEWISE_QWEN_BASE` | Qwen3.5-0.8B snapshot folder | pinned snapshot under `HF_HOME` |
| `RIPEWISE_B1_DIR` | deployed B1 model folder (holds `mmproj-BF16.gguf`) | `<repo>/models/qwen3.5-0.8b-ripeness-b1` |
| `RIPEWISE_LLAMA_CPP` | llama.cpp checkout with `convert_lora_to_gguf.py` | `<training>/qwen-tune/llama.cpp` |
| `HF_HOME` | Hugging Face cache | `<training>/hf-cache` |
| `PY` | python used by `select_v6.sh` | `python3` |
| `GPU_HOST` | ssh host of the GPU machine, used by `select_v6.sh` | `gpu4090` |

The shell scripts require `RIPEWISE_TRAINING_DIR`; `select_v6.sh` also requires `RIPEWISE_B1_DIR`.
Install the Python packages with `pip install -r requirements.txt`. Training uses CUDA when available, otherwise MPS.

## Running the round 29 pipeline

Run the scripts from this folder, with the variables above set.

1. Prepare the apple and tomato crops with the `../produce/prep_*.py` scripts, then run `build_manifests.py` (test sets) and `build_val_v6.py` (pass-1 validation set).
2. `train_lora_v6.py <fruit|pass1>` trains an adapter (`fruit` is `banana`, `apple` or `tomato`). It writes one adapter per epoch. Settings such as `EPOCHS`, `LR` and `RANK` are read from the environment (see the docstring).
3. `lora_convert_v6.py ADAPTER_DIR OUT.gguf` converts an adapter to a GGUF LoRA for llama.cpp.
4. `select_v6.sh <fruit|pass1> <port>` fetches the epoch adapters, converts them, serves them with llama-server and scores every epoch on the validation split (`score_stage_v6.py`, `pass1_v6.py`).
5. `final_v6.py` runs the end-to-end two-pass test once with the chosen epochs. `stepA_v6.py` checks that switching adapters per request works.
