# Data workspace

- `datasets.csv`: source register with publisher counts.
- `labels.csv`: annotation template; `group_id` identifies the physical fruit/bunch across photos.
- `evaluation.csv`: model evaluation log template.
- `raw/`: local original datasets and photographs.
- `processed/`: prepared images and split manifests.

Add source, license and attribution before importing data. Keep images out of Git and follow the [split and evaluation rules](../docs/DATASETS.md#evaluation-method).
