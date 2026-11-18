# Qwen3.5-0.8B ripeness tuning experiments

Scripts for tuning Qwen3.5-0.8B on fruit ripeness. There are two families.

## Tensor retraining (rounds 11-28 in docs/MODEL_WORK_LOG.md)

Retrain a few chosen tensors of the model and score them on the banana, apple and tomato splits.

- `common.py`: shared prompt, data loading and scoring
- `data_v2.py` to `data_v5.py`, `train_v2.py` to `train_v5.py`, `train_tensors.py`: data mixes and training loops
- `saliency.py`, `probe.py`, `apple_conf.py`, `eval_ckpt.py`: analysis and evaluation of checkpoints
- `produce_common.py`, `produce_score.py`: prompt, schema and scoring for the multi-fruit experiments
- `merge_export.py`: merge trained tensors into a model folder
- `build_manifests.py`: image manifests for the scorers
- `run_segments.sh`, `run_segments_v3.sh`, `run_segments_v4.sh`, `run_segments_v5.sh`: run training in 27-minute segments until it reports `TRAIN DONE`

## Two-pass add-ons (round 29)

Pass 1 names the fruit; pass 2 reads the ripeness stage with a small LoRA adapter per fruit. All files ending in `_v6` belong here, plus `v6_common.py`.

The chosen add-ons are in `models/ripeness-addons/`.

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
| `PY` | python used by the shell scripts | `python3` in `select_v6.sh`, `.venv/bin/python` in `run_segments*.sh` |
| `GPU_HOST` | ssh host of the GPU machine, used by `select_v6.sh` | `gpu4090` |

The shell scripts require `RIPEWISE_TRAINING_DIR`; `select_v6.sh` also requires `RIPEWISE_B1_DIR`.
Install the Python packages with `pip install -r requirements.txt`. Training uses CUDA when available, otherwise MPS.

## Running the round 29 pipeline

Run the scripts from this folder, with the variables above set.

1. `build_val_v6.py` builds the pass-1 validation manifest.
2. `train_lora_v6.py <fruit|pass1>` trains an adapter (`fruit` is `banana`, `apple` or `tomato`). It writes one adapter per epoch. Settings such as `EPOCHS`, `LR` and `RANK` are read from the environment (see the docstring).
3. `lora_convert_v6.py ADAPTER_DIR OUT.gguf` converts an adapter to a GGUF LoRA for llama.cpp.
4. `select_v6.sh <fruit|pass1> <port>` fetches the epoch adapters, converts them, serves them with llama-server and scores every epoch on the validation split (`score_stage_v6.py`, `pass1_v6.py`).
5. `final_v6.py` runs the end-to-end two-pass test once with the chosen epochs. `stepA_v6.py` checks that switching adapters per request works.
