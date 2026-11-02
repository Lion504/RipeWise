# Data workspace

- `datasets.csv`: source register with publisher counts.
- `labels.csv`: annotation template; `group_id` identifies the physical fruit/bunch across photos.
- `evaluation.csv`: model evaluation log template.
- `raw/`: local original datasets and photographs.
- `processed/`: prepared images and split manifests.

Add source, license and attribution before importing data. Keep images out of Git and follow the [split and evaluation rules](../docs/DATASETS.md#evaluation-method).

The local BananaImageBD copy is kept in the ignored repository-root folder `BananaImageBD A Comprehensive Image Dataset of Common Banana Varieties with Different Ripeness Stages in Bangladesh/`. Use its `Banana Ripeness Detection Dataset/` originals for the ripeness baseline; keep augmented images separate. Both `.jpg` and `.jpeg` files are present. The variety-classification folders are a separate task.

Source: Md Hasanul Ferdaus and coauthors, *BananaImageBD*, version 2, [DOI 10.17632/ptfscwtnyz.2](https://data.mendeley.com/datasets/ptfscwtnyz/2), CC BY 4.0. Folder labels provide provisional ripeness labels, not visible-condition annotations. Keep source labels, reviewed labels, grouping and splits in the data/evaluation records; do not load dataset images or ground-truth labels into application scan history.
