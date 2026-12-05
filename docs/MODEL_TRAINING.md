# Model training summary

How the ripeness model was reached, from 9 to 18 November 2026,
in 29 measured rounds. Each round was picked on a validation set and tested
once on held-out photos.

## Goal

Grade banana, apple and tomato ripeness at 90% or more with the small
Qwen3.5-0.8B model (Q4_K_M, served locally by llama.cpp), without the user
naming the fruit, and fast enough for a phone scan.

## Datasets

| Fruit | Stage dataset | Stages in the app | Licence |
| --- | --- | --- | --- |
| Banana | [BananaImageBD v2](https://doi.org/10.17632/ptfscwtnyz.2) | unripe, turning, ripe, overripe | CC BY 4.0 |
| Apple | [Multi-Stage Apple Dataset v4](https://doi.org/10.17632/gfcmdbvw65.4) | unripe, turning, ripe | CC BY-NC 4.0 applied (non-commercial) |
| Tomato | [OpenField-BD Tomato Maturity](https://doi.org/10.5281/zenodo.20176021) | unripe, ripe | CC BY 4.0 |

[THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md) lists every dataset used to train the add-ons, with authors and licences. No images are redistributed.

The test sets are apple (304 photos), tomato (418) and banana (80), plus harder banana sets with new backgrounds, indoor light, blur, and fruit cut by the frame edge or small in it. The validation set was used to choose each add-on's epoch, using phone-format answers.

## What was tried

| Rounds | Method | Outcome |
| --- | --- | --- |
| 1-8 | Prompt and answer-format settings on the plain model | Every answer valid and non-fruit rejected, but banana ripeness only 46/80 (57.5%), and labels changed from run to run |
| 9-15, 17-18, 20-22 | Small separate classifiers and colour measurement | Banana and apple above 90%, tomato stuck at 83-85%; a second model per fruit to ship and maintain |
| 11, 16, 19, 23-24 | Retraining a few tensors of Qwen3.5-0.8B for banana ("B1") | Banana 72/80 (90%) with thinking off, robust on harder photos; app scans worked |
| 25-28 | One retrained Qwen for all three fruits | Rejected: the fruits competed for the same few tensors, so a gain on one cost another |
| **29** | **Two passes with one small add-on per fruit** | **Chosen, used by the app** |

## Final method (round 29)

- **Pass 1** names the fruit: banana, apple, tomato, none or unclear.
- **Pass 2** loads that fruit's small low-rank add-on (LoRA, about 13 MB) and
  reads the stage. llama-server loads all four add-ons once and picks one per
  request. With the add-on off, the answers are identical to the plain model.
- **Separate add-ons:** each fruit has its own, so training one cannot harm
  another.
- **Training data:** every training photo was used, with flips, small turns,
  light and colour changes, blur and new backgrounds, plus class weights for the
  rarer stages.
- **Choosing an epoch:** the epoch for each add-on was picked on the full
  validation set, using real phone-format answers.

| Add-on | Chosen epoch | Validation |
| --- | --- | --- |
| Fruit naming | 4 | 844/846 |
| Apple | 6 | 278/304 (91.4%) |
| Tomato | 5 | 398/416 (95.7%) |
| Banana | 6 | 57/58 (small set) |

## Results (test, run once, fruit and stage both right)

| Test set | Photos | Correct | Earlier banana-only model (B1) |
| --- | --- | --- | --- |
| Apple | 304 | 292 (96.1%) | |
| Tomato | 418 | 389 (93.1%) | |
| Banana | 80 | 75 (93.8%) | 73 |
| Banana, new backgrounds (3 sets) | 480 | 428 (89.2%) | 403 |
| Banana, indoor light | 160 | 147 | 144 |
| Banana, blur | 80 | 75 | 72 |
| Banana, cut by frame edge | 80 | 60 | 62 |
| Banana, small in frame | 80 | 37 | 41 |

- **Non-fruit and dark photos:** 70 of 71 non-fruit photos were named "none",
  and 20 of 20 dark photos "unclear".
- **Speed:** a scan takes about 0.6 s on a Mac, against about 2 s for B1 and
  8 s for the first setup.
- **Weak spots:** bananas that are small in the frame or cut off by its edge
  (pass 1 misses them), apple semi-mature, and tomato ready. The banana
  validation set is small, so that epoch choice is less certain.

## Published model versions

After round 29, the add-ons were trained further in the separate training repository ([fruit-ripeness-vlm](https://github.com/Lion504/fruit-ripeness-vlm)) and published on [Hugging Face](https://huggingface.co/timo6677/qwen3.5-0.8b-fruit-ripeness-lora). The app and the laptop server use the published files, not the round-29 files above.

| Version | Date | Change | Shop and home photos (Packeat test): real fruit named, of 303 |
| --- | --- | --- | --- |
| 1.0.0 | 20 Nov 2026 | First release | 231 |
| 1.0.1 | 28 Nov 2026 | Fruit naming retrained with everyday non-fruit photos | 40 (answered "none" for most real fruit) |
| 1.1.0 | 5 Dec 2026 | Fruit naming retrained with real shop and home photos | 295 (97.4%) |

Only the fruit-naming add-on changed between these versions. Details, the other test sets and the limits are on the model card.

## Where things are

- **Add-ons, and how the app serves them:** [models/ripeness-addons](../models/ripeness-addons/README.md)
- **Training, selection and test scripts:** [experiments/qwen_tune](../experiments/qwen_tune/README.md)
- **Metrics and figure scripts:** [experiments/metrics](../experiments/metrics/README.md)
