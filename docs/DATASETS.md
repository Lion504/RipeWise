# RipeWise data and evaluation plan

We will use **BananaImageBD originals for ripeness** and **the Mendeley fresh/rotten originals for visible deterioration**. Evaluation images will come from existing datasets.

## Free/open image sources

| Source                                                                                                                     | Available amount and labels                                                                                                                                                                                                                                                     | License shown by publisher                                                                            | Recommended use                                                                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [BananaImageBD v2](https://data.mendeley.com/datasets/ptfscwtnyz/2), DOI `10.17632/ptfscwtnyz.2`                           | Ripeness: **820 original** JPEGs — green 212, semi-ripe 204, ripe 201, overripe 203; a separate augmented set has 2,457 images. Also 2,471 original variety images. 256 × 256 pixels.                                                                                           | **CC BY 4.0**; credit the dataset creators and version.                                               | Best small starting set for banana ripeness. Use the original ripeness folder first. Bangladesh varieties and capture conditions will not represent every supermarket banana. Overripe is a ripeness label, not proof of spoilage. |
| [Fresh and Rotten Fruits Dataset v1](https://data.mendeley.com/datasets/bdd69gyhv8/1), DOI `10.17632/bdd69gyhv8.1`         | **3,200 original** images; **16 classes**, fresh/rotten for eight fruits including banana. An additional augmented release contains 12,335 images. The [authors' paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC9469664/) reports **200 fresh + 200 rotten banana originals**. | **CC BY 4.0**; credit Sultana, Jahan and Uddin (2022).                                                | A separate visible-condition baseline. Keep original source labels; do not turn every “overripe” photo in another dataset into “rotten.” Full original archive is about 2.6 GB according to the publisher.                         |
| [Fruits-360 100 × 100](https://github.com/fruits-360/fruits-360-100x100/blob/main/README.md), README version `2026.9.27.0` | **190,876 images**, **268 classes**, including fruits and vegetables; 143,177 training and 47,699 test images. The repository changes over time: pin a commit before use.                                                                                                       | **CC BY-SA 4.0**; preserve attribution and applicable ShareAlike terms for redistributed adaptations. | Later recognition experiments. Mostly isolated, small images with controlled backgrounds are a weak substitute for real shop photos. Species recognition accuracy does not measure ripeness accuracy.                              |

## Evaluation method

Use the human-reviewed definitions and source mappings in [BANANA_LABELS](BANANA_LABELS.md). Product limitations are defined in [PLAN](PLAN.md#product-and-first-useful-result).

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

In `data/evaluation.csv`, status fields use `assessed`, `unclear` or `unsupported`; condition fields use [BANANA_LABELS](BANANA_LABELS.md). A blank expected condition means unannotated, not a negative example. A blank prediction means no label was returned; status and error fields distinguish abstention from technical failure.
