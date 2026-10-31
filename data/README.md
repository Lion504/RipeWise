# Data workspace

This folder contains research metadata and empty collection/evaluation templates. **No training images or completed model evaluations are included.**

- `datasets.csv`: curated source register; publisher counts, not downloaded-file counts.
- `labels.csv`: empty image annotation template. `group_id` must identify the physical fruit/bunch across photos and days to prevent split leakage.
- `evaluation.csv`: empty evaluation log; distinguish mock, real-model and manual results.
- `raw/`: local original datasets and photographs; keep images out of Git.
- `processed/`: local prepared images/manifests; split before augmentation.

Follow [the data and evaluation plan](../docs/DATASETS.md). Add source, license and attribution before importing external files. Do not combine augmented variants across splits. A dataset's `fresh` or `rotten` label describes its annotation scheme and does not validate food safety claims.
