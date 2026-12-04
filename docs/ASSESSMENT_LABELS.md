# Assessment label definitions

Version 1 annotation and API vocabulary, used for every supported item (banana, apple, tomato). These are project guidelines for visible appearance, not validated measures of freshness or safety. We assess ripeness and visible condition separately and leave unsupported judgments as `null`.

## Ripeness

| API label | Visual annotation guide |
| --- | --- |
| `unripe` | Peel predominantly green |
| `turning` | Clear mixture of green and yellow |
| `ripe` | Peel predominantly yellow; limited brown spotting may be present |
| `overripe` | Extensive spotting or darkening consistent with advanced ripeness |
| `null` | Insufficient or ambiguous visual evidence |

Colour and spotting depend on cultivar and lighting. Dark patches may also reflect damage; they do not automatically establish `overripe` or decay. Annotators record ambiguity rather than force a class.

## Per-fruit stages

The model scan uses the stage names of each fruit's dataset and maps them to the four API ripeness labels.

| Fruit | Model stage | API label |
| --- | --- | --- |
| Banana | `unripe` | `unripe` |
| Banana | `turning` | `turning` |
| Banana | `ripe` | `ripe` |
| Banana | `overripe` | `overripe` |
| Apple | `immature` | `unripe` |
| Apple | `semi-mature` | `turning` |
| Apple | `mature` | `ripe` |
| Tomato | `not_yet` (green or half-ripe) | `unripe` |
| Tomato | `ready` (fully ripe) | `ripe` |

Apple and tomato scans never return `overripe`. A stage the model cannot judge gives `unclear` and a `null` ripeness. The model scan does not check visible condition, so `visible_condition` is `null` for every model scan.

## Visible condition

| API label | Visual annotation guide |
| --- | --- |
| `no_obvious_defects` | No visible damage in the photographed area |
| `minor_defects` | Limited superficial marks, scratches or localized discoloration |
| `major_defects` | Substantial damage, such as an open split or exposed flesh |
| `possible_decay` | Signs suggest decay, such as mold-like growth; spotting alone is insufficient |
| `null` | Condition cannot be determined reliably |

Ordinary ripeness spotting alone does not count as a defect. When multiple conditions are visible, use `possible_decay` if supported, otherwise `major_defects`, then `minor_defects`; describe the evidence in observations. `no_obvious_defects` applies only to the visible area and makes no claim about internal condition.

## Dataset mapping

| Source label | Treatment |
| --- | --- |
| BananaImageBD `Green` | `unripe` |
| BananaImageBD `Semi-ripe` | `turning` |
| BananaImageBD `Ripe` | `ripe` |
| BananaImageBD `Overripe` | `overripe` |
| Apple `immature`, `semi-mature`, `mature` | `unripe`, `turning`, `ripe` |
| OpenField-BD Tomato Maturity, not yet ripe | `unripe` |
| OpenField-BD Tomato Maturity, ripe | `ripe` |
| Fresh/rotten source labels | Preserve the original label; review each image before assigning our condition categories |

The ripeness mapping is an initial mapping for evaluation, subject to label review. It supplies no condition label. We do not map `fresh` automatically to `no_obvious_defects` or `rotten` to `overripe`. Unreviewed condition labels remain unannotated and are excluded from condition accuracy metrics.

## Annotation and output rules

- Use existing datasets; record the original source label alongside our reviewed labels and notes.
- Review conflicting labels before including an image in scored evaluation. See [MODEL_TRAINING.md](MODEL_TRAINING.md) for the training and test method.
- Blur, poor lighting, obstruction or multiple ambiguous targets can prevent assessment. Use the [API status rules](API.md#scan-response) to distinguish `unclear` from `unsupported`.
- Explain visible evidence and uncertainty. We provide no freshness percentage, food-safety verdict, consumption-time recommendation or automatic buying decision.
