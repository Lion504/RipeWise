# RipeWise data and evaluation plan

Research checked: **30 October 2026**. No image dataset has been downloaded, cleaned, labelled, or used for training in this starter. Counts below are publisher-reported; count the selected files again after downloading a pinned version.

Start with **BananaImageBD originals for ripeness**, **the Mendeley fresh/rotten originals for visible deterioration**, and **your own phone photos for realistic evaluation**. Qwen is already pretrained: Sprint 1 can evaluate it with a prompt and a small local buying guide. Downloading images does not automatically teach the model; fine-tuning is a separate, optional experiment.

## Free/open image sources

| Source | Available amount and labels | License shown by publisher | Recommended use |
| --- | --- | --- | --- |
| [BananaImageBD v2](https://data.mendeley.com/datasets/ptfscwtnyz/2), DOI `10.17632/ptfscwtnyz.2` | Ripeness: **820 original** JPEGs — green 212, semi-ripe 204, ripe 201, overripe 203; a separate augmented set has 2,457 images. Also 2,471 original variety images. 256 × 256 pixels. | **CC BY 4.0**; credit the dataset creators and version. | Best small starting set for banana ripeness. Use the original ripeness folder first. Bangladesh varieties and capture conditions will not represent every supermarket banana. Overripe is a ripeness label, not proof of spoilage. |
| [Fresh and Rotten Fruits Dataset v1](https://data.mendeley.com/datasets/bdd69gyhv8/1), DOI `10.17632/bdd69gyhv8.1` | **3,200 original** images; **16 classes**, fresh/rotten for eight fruits including banana. An additional augmented release contains 12,335 images. The [authors' paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC9469664/) reports **200 fresh + 200 rotten banana originals**. | **CC BY 4.0**; credit Sultana, Jahan and Uddin (2022). | A separate visible-condition baseline. Keep original source labels; do not turn every “overripe” photo in another dataset into “rotten.” Full original archive is about 2.6 GB according to the publisher. |
| [Fruits-360 100 × 100](https://github.com/fruits-360/fruits-360-100x100/blob/main/README.md), README version `2026.9.27.0` | **190,876 images**, **268 classes**, including fruits and vegetables; 143,177 training and 47,699 test images. The repository changes over time: pin a commit before use. | **CC BY-SA 4.0**; preserve attribution and applicable ShareAlike terms for redistributed adaptations. | Later recognition experiments. Mostly isolated, small images with controlled backgrounds are a weak substitute for real shop photos. Species recognition accuracy does not measure ripeness accuracy. |
| **Your own Android photo pilot** | **Target: 300 photos**, within a practical 200–500 range, from at least 60 distinct physical bananas/items or bunches across several purchase batches. These are planning targets; **0 collected by this starter**. | You control your own photographs; decide and record a license before public release. | Most valuable real-world test set. Include the actual phone, natural/shop light, clutter, several angles, and failure cases. Keep all photos of the same item/bunch together in one split. |

For later vegetable work, [Fresh and Stale Images of Fruits and Vegetables](https://www.kaggle.com/datasets/raghavrpotdar/fresh-and-stale-images-of-fruits-and-vegetables) lists apple, banana, bitter gourd, capsicum, orange and tomato in 12 fresh/stale classes and roughly 14.7k files under CC0. **Treat it as a candidate requiring a provenance audit:** the card describes video frames, heavy augmentation, and borrowed images. Its headline file count is not a count of independent fruit samples, and the displayed license does not resolve the rights of every borrowed image.

Do not assume that every downloadable Kaggle dataset is open. The common [Sriram fresh/rotten dataset](https://www.kaggle.com/datasets/sriramr/fruits-fresh-and-rotten-for-classification) currently shows **License: Unknown**. Prefer the attributed Mendeley alternative above for the initial project.

## A practical banana pilot

1. Write the annotation guide before collecting examples. Record visible peel colour, spotting, bruising or visible deterioration separately from the buyer's intended use. Use `unripe`, `turning`, `ripe`, `overripe`, and `uncertain` as proposed pilot labels; retain the original dataset label in another column. Map “green” to `unripe` and “semi-ripe” to `turning` only after inspecting examples. Align these names with the final application schema before import.
2. Aim for about 50 banana photos per ripeness class (200 total), plus 50 ambiguous/damaged banana photos and 50 negative cases such as other produce, empty scenes and poor lighting. Spread classes across items and backgrounds. These numbers are an initial collection budget, not a statistical guarantee.
3. Record the physical item or bunch ID, acquisition session, date, phone, source, license, annotation and uncertainty. Photographing the same banana from ten angles creates ten images but only one independent item.
4. Have a second person independently label at least 20% of the pilot. Discuss disagreements and record uncertain examples instead of forcing a confident label. An agreement score is evidence about the label process; it is not evidence of laboratory food safety.
5. Allocate whole item/bunch groups approximately 60% development, 20% validation and 20% frozen test, while balancing labels where possible. Group repeat visits to the same banana across days together. If a source has no item IDs, inspect near-duplicates, group likely sequences and document what remains unknown.
6. Split original images **before** augmentation. Keep transformed copies and near-duplicate video frames with their parent. Use public training data for development and a separate own-phone test set for the most meaningful demo evaluation.

The app's claim is **assistance with visible ripeness and buying preference**. A single photo cannot establish internal quality, contamination, pesticide residues or whether food is safe to eat. “Eat today” and “buy for later” are different preferences; avoid a universal “best fruit” score. Brown spotting alone must not be treated as proof of rot.

## What to measure

For Sprint 1, use a small frozen smoke set of at least 20 varied photos and record each result, failure and latency. This verifies the workflow; it does not establish general accuracy. For Sprint 2/3, grow the held-out phone set and record:

- Ripeness confusion matrix, per-class precision/recall and macro F1 on labelled banana examples.
- How often supported bananas are accepted, uncertain, or rejected, and how often non-bananas are incorrectly accepted as bananas.
- Results for low light, multiple objects, blur and damaged examples separately.
- Median and 95th-percentile end-to-end latency, model/version, image size, prompt version and hardware.
- Valid structured-response rate, API failures and explicit abstentions. Report both accepted-case accuracy and total coverage so abstention cannot hide poor performance.
- A short user task: can an inexperienced buyer explain the advice and make a suitable “today/later” choice? Record observations without presenting a tiny classroom sample as a broad usability study.

Do not display model-generated percentages as calibrated confidence. Record the decision and observable evidence; confidence calibration needs a separate evaluation.

Templates are in [data/labels.csv](../data/labels.csv) and [data/evaluation.csv](../data/evaluation.csv). They contain headers only. Keep actual results distinct from expected behaviour and illustrative examples.

## External API for the course requirement

**Fruityvice is a small, useful first integration:** the backend can request a fruit information card after identifying a banana. Its [official documentation](https://www.fruityvice.com/) describes `GET /api/fruit/{name}` and nutritional values per **100 g**. Keep this information separate from visual ripeness and buying advice. An API response is not training data or evidence that the photographed banana is fresh.

Validate [the banana endpoint](https://www.fruityvice.com/api/fruit/banana) during Sprint 1 and record the actual response or blocker. No API probe output is retained in this scaffold. The examined documentation does not establish an open redistribution license or uptime guarantee.

Integration acceptance: validate the response, store source and retrieval time if caching, use a short timeout, and show `live`, `cached` or `unavailable` accurately. Disable network access during a test and confirm the local scan and buying guide still work. Never show a fixture as a live response.

[USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/) is a later alternative when vegetable coverage and clearer data licensing matter. Its data are CC0/public domain, its normal API requires a data.gov key, and the guide provides a limited `DEMO_KEY` for exploration. Store a real key only on the backend. It provides nutrition records, not visual freshness labels. Do not implement both services in Sprint 1 unless the first is blocked.

## Download and attribution procedure

1. Choose only the required dataset/version. Save its source URL, license, citation, retrieval date and archive checksum in `data/datasets.csv` or a versioned supplementary manifest.
2. Download originals into `data/raw/` locally; do not commit large image archives to Git. Inspect class names, duplicates, label balance and provenance before importing.
3. Add image-level metadata to `data/labels.csv`, including the original source label and a group ID. Generate project labels separately, documenting every mapping.
4. Save prepared splits under `data/processed/`. Keep an immutable test manifest. Add augmentations to training only.
5. Preserve dataset notices and credits with any redistributed data. This starter does not choose a project-wide data license on your behalf.
