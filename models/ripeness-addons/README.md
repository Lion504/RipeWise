# Ripeness add-ons for Qwen3.5-0.8B

Four small low-rank adapters (GGUF) for Qwen3.5-0.8B grade bananas, apples and tomatoes in two passes: the first add-on names the fruit, and the second gives that fruit's stage. The files are not in this repository. They come from the Hugging Face model release [timo6677/qwen3.5-0.8b-fruit-ripeness-lora](https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora), pinned to commit `aca54ebe8b75a2209fb956e097c9e76d5794ff43` (model version 1.1.0). The phone app downloads the same commit (`mobile/src/onPhone/manifest.ts`).

## Download

```sh
just model-download
```

This fetches the release into `MODEL_DIR` (default `models/ripewise-model/`, git-ignored), about 813 MB, and checks every file against the release's `SHA256SUMS`. Files that are already there and correct are kept, so running it again after a model update downloads only what changed.

| ID | File | Job | Answers |
| --- | --- | --- | --- |
| 0 | `addons/fruit_naming.gguf` | Names the fruit | `banana`, `apple`, `tomato`, `none`, `unclear` |
| 1 | `addons/banana_stage.gguf` | Banana stage | `unripe`, `turning`, `ripe`, `overripe` |
| 2 | `addons/apple_stage.gguf` | Apple stage | `immature`, `semi-mature`, `mature` |
| 3 | `addons/tomato_stage.gguf` | Tomato stage | `not_yet` (green or half-ripe), `ready` (fully ripe) |
| | `base/Qwen3.5-0.8B-Q4_K_M.gguf` | Base language model (Apache 2.0) | |
| | `base/mmproj-BF16.gguf` | Vision part (Apache 2.0) | |

The add-ons only work with these exact base files.

## Serving

`just model-server` loads the base model and all four add-ons once, in the order of the table (the ID is the position in the `--lora` list), and switches them off with `just model-addons-off`. It listens on 127.0.0.1:8090.

Every request names all four add-ons, scale 1 for the one in use and 0 for the others, and sends `"cache_prompt": false`; otherwise llama-server can carry the previous request's add-on or cached prompt into the next answer. Thinking is off, temperature 0, and each pass may write 64 tokens. The prompts and answer schemas are in `backend/app/services/addon_prompts.py`.

## Model version 1.1.0

Only the fruit-naming add-on changed from 1.0.1: it was retrained with real shop and home photos. On 2,316 shop and home photos (the Packeat test), it names 295 of 303 real fruits correctly and answers "none" for 1,909 of 2,013 look-alikes; version 1.0.1 named 40 of the 303. Results, limits, training data and licences are on the [model card](https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora) and in [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).

The add-ons are CC BY-NC 4.0: non-commercial use only. RipeWise is a non-commercial university project.

Before December 2026 this folder held the round-29 add-on files (`pass1_ep4.gguf`, `banana_ep6.gguf`, `apple_ep6.gguf`, `tomato_ep5.gguf`); they are in the git history and in [`docs/MODEL_TRAINING.md`](../../docs/MODEL_TRAINING.md).
