# RipeWise data and evaluation plan

We use **BananaImageBD originals for banana ripeness**, the **Mendeley Tomato Maturity dataset for tomato stages**, the **Mendeley Multi-Stage Apple dataset for apple ripeness**, and **the Mendeley fresh/rotten originals for visible deterioration**. Evaluation images come from reviewed open-access datasets.

The ripeness add-ons (round 29) were trained on BananaImageBD v2 (banana), the Mendeley Multi-Stage Apple dataset (`gfcmdbvw65` v4, apple) and OpenField-BD Tomato Maturity (Zenodo 20176021, tomato). See [the add-ons](../models/ripeness-addons/README.md).

## Free/open image sources

| Source | Available amount and labels | License shown by publisher | Recommended use |
|---|---|---|---|
| [BananaImageBD v2](https://data.mendeley.com/datasets/ptfscwtnyz/2), DOI `10.17632/ptfscwtnyz.2` | Ripeness: **820 original** JPEGs — green 212, semi-ripe 204, ripe 201, overripe 203; a separate augmented set has 2,457 images. Also 2,471 original variety images. 256 × 256 pixels. | **CC BY 4.0**; credit the dataset creators and version. | Best small starting set for banana ripeness. Use the original ripeness folder first. Overripe is a ripeness label, not proof of spoilage. |
| [Tomato Maturity Detection & Quality Grading](https://data.mendeley.com/datasets/s42kpg8h37/1), DOI `10.17632/s42kpg8h37.1` | Maturity & Ripeness: **2,400+ original** images categorized across maturity stages (*immature/green*, *semi-mature/turning*, *mature/ripe*) and quality grading (*fresh* vs. *damaged*). | **CC BY 4.0**; credit Mendeley Data authors. | Ground-truth baseline for tomato ripeness stages mapping to USDA color standards (Green, Turning, Red) and defect detection. |
| [OpenField-BD Tomato Maturity](https://zenodo.org/records/20176021), Zenodo `20176021` | Tomato maturity photos taken in open fields, used for the two tomato stages (not yet ripe, ripe). | **CC BY 4.0**; credit the dataset creators. | Used to train the tomato add-on (round 29). |
| [Multi-Stage Apple Dataset for Precision Agriculture](https://data.mendeley.com/datasets/gfcmdbvw65/4), DOI `10.17632/gfcmdbvw65.4` | Ripeness & Growth: **1,850+ images** covering progressive maturity stages (*immature/green*, *transitional/turning*, *mature/ripe*) captured under real orchard conditions. | **CC BY 4.0**; credit Mendeley Data authors. | Baseline for apple ground-color transition and ripeness classification under realistic lighting conditions. |
| [Fresh and Rotten Fruits Dataset v1](https://data.mendeley.com/datasets/bdd69gyhv8/1), DOI `10.17632/bdd69gyhv8.1` | **3,200 original** images; **16 classes**, fresh/rotten for eight fruits including banana and apple. An additional augmented release contains 12,335 images. | **CC BY 4.0**; credit Sultana, Jahan and Uddin (2022). | A separate visible-condition baseline. Keep original source labels; do not turn every “overripe” photo in another dataset into “rotten.” |
| [Fruits-360 100 × 100](https://github.com/fruits-360/fruits-360-100x100/blob/main/README.md), README version `2026.9.27.0` | **190,876 images**, **268 classes**, including fruits and vegetables; 143,177 training and 47,699 test images. | **CC BY-SA 4.0**; preserve attribution and applicable ShareAlike terms. | Later recognition experiments. Species recognition accuracy does not measure ripeness accuracy. |

## Evaluation method

Use the human-reviewed definitions and source mappings in [ASSESSMENT_LABELS](ASSESSMENT_LABELS.md). Product limitations are defined in [PLAN](PLAN.md#product-and-first-useful-result).

Split by physical fruit/bunch, capture session and source before augmentation. Keep related photos in one split and reserve an untouched final test set.

For each run, record image source/split, model and vision-file checksums, runtime revision, quantization, processor/image settings, prompt version, context size, generation settings, package versions and hardware. Keep raw responses and failures alongside parsed results.

## Metrics

The smoke set verifies the workflow; the held-out benchmark measures:

- Separate ripeness and visible-condition confusion matrices, per-class precision/recall and macro F1 on reviewed labels. Exclude unannotated condition labels from condition metrics.
- How often supported bananas are accepted, uncertain, or rejected, and how often non-bananas are incorrectly accepted as bananas.
- Results for low light, multiple objects, blur and damaged examples separately.
- Median and 95th-percentile end-to-end latency, model/version, image size, prompt version and hardware.
- Valid structured-response rate, API failures and explicit abstentions. Report both accepted-case accuracy and total coverage so abstention cannot hide poor performance.

Record the decision and observable evidence; confidence calibration needs a separate evaluation.

Templates are in [data/labels.csv](../data/labels.csv) and [data/evaluation.csv](../data/evaluation.csv). They contain headers only. Keep actual results distinct from expected behaviour and illustrative examples.

In `data/evaluation.csv`, status fields use `assessed`, `unclear` or `unsupported`; condition fields use [ASSESSMENT_LABELS](ASSESSMENT_LABELS.md). A blank expected condition means unannotated, not a negative example. A blank prediction means no label was returned; status and error fields distinguish abstention from technical failure.
