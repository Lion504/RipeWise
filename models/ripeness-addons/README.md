# Ripeness add-ons for Qwen3.5-0.8B

Four small add-ons (low-rank adapters, GGUF, about 13 MB each) for the
Qwen3.5-0.8B model. Together they grade the ripeness of bananas, apples and
tomatoes in two passes: the first add-on names the fruit, the second gives that
fruit's stage. They are the chosen models of training round 29; see
[`docs/MODEL_TRAINING.md`](../../docs/MODEL_TRAINING.md).

The app uses them: `just model-server` serves the base model with all four add-ons, and the backend runs with `MODEL_MODE=model`.

| File | Job | Answers | Chosen epoch |
| --- | --- | --- | --- |
| `pass1_ep4.gguf` | Names the fruit | `banana`, `apple`, `tomato`, `none`, `unclear` | 4 of 6 |
| `banana_ep6.gguf` | Banana stage | `unripe`, `turning`, `ripe`, `overripe` | 6 of 8 |
| `apple_ep6.gguf` | Apple stage | `immature`, `semi-mature`, `mature` | 6 of 8 |
| `tomato_ep5.gguf` | Tomato stage | `not_yet` (green or half-ripe), `ready` (fully ripe) | 5 of 8 |

Checksums are in `SHA256SUMS`.

## Base model

The add-ons only work with the original Qwen3.5-0.8B weights:

| File | How it was made | SHA256 |
| --- | --- | --- |
| Language model, Q4_K_M | Qwen3.5-0.8B (Hugging Face snapshot `2fc0636`) converted to GGUF and quantised with llama.cpp, converter commit `9a532ae` | `064f849039761d364d8139b76628fd18a52be6173a40818f1e33e676c444ccc1` |
| Vision part, `mmproj-BF16.gguf` | The deployed vision file, unchanged | `d312c4d02fd46eea7a16e4f3bbb58840e6222209322ca1e33ca03247ad8935d6` |

Neither file is in the repository. Use exactly these files: the add-ons do not
fit the banana-only retrained model (`Qwen3.5-0.8B-ripeness-Q4_K_M.gguf`).

## Serving

`just model-server` loads all four add-ons once, in this order, and switches them off:

```bash
llama-server -m Qwen3.5-0.8B-Q4_K_M.gguf --mmproj mmproj-BF16.gguf \
  --lora models/ripeness-addons/pass1_ep4.gguf \
  --lora models/ripeness-addons/banana_ep6.gguf \
  --lora models/ripeness-addons/apple_ep6.gguf \
  --lora models/ripeness-addons/tomato_ep5.gguf \
  --lora-init-without-apply --jinja -c 8192
```

It then sends one POST to `/lora-adapters` with every scale set to 0
(`just model-addons-off`). Without it, a request that has no `lora` field runs
with all add-ons on.

Each request picks one add-on with `"lora": [{"id": N, "scale": 1}]`, where `N`
is the add-on's position in the `--lora` list (0 = fruit naming, 1 = banana,
2 = apple, 3 = tomato). Add-ons not listed run at scale 0. Use thinking off and
temperature 0. The prompts and strict answer schemas are in
`experiments/qwen_tune/v6_common.py`.

## Results (test sets, run once)

End to end: the fruit is named by the first add-on, and a wrong fruit counts as
wrong.

| Test set | Photos | End to end |
| --- | --- | --- |
| Apple | 304 | 96.1% |
| Tomato (2 stages) | 418 | 93.1% |
| Banana | 80 | 93.8% |

Non-fruit photos: 70 of 71 named `none`. Dark photos: 20 of 20 named `unclear`.
On a Mac mini (M4) one scan takes about 0.6 s. Bananas that are small in the
frame or cut by the edge are often not recognised; see round 29.

## Training

- Rank 16, applied to the 6 full-attention layers and the feed-forward part of
  all 24 layers. The other 18 attention layers cannot be converted to GGUF with
  the current llama.cpp converter.
- Learning rate 1e-4 with warm-up and cosine decay. Flips, small turns, light
  and colour changes, blur and new backgrounds. Class weights for the rarer
  stages.
- The epoch was chosen on the full validation set with phone-format answers.
- Code: `experiments/qwen_tune/train_lora_v6.py`.

## Data and licences

- Base model: Qwen3.5-0.8B, Apache 2.0.
- Banana: BananaImageBD v2, CC BY 4.0.
- Apple: Multi-Stage Pixel-Level Annotated Apple Dataset (Mendeley
  `gfcmdbvw65` v4). The record page says CC BY 4.0 and its article says
  CC BY-NC 4.0, so treat these add-ons as non-commercial.
- Tomato: OpenField-BD Tomato Maturity (Zenodo 20176021), CC BY 4.0.

RipeWise is a non-commercial university project.
