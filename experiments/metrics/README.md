# Model round metrics and figures

Scripts that turn the saved per-photo answers of round 29 into metrics and a
figure.

- `round29_metrics.py`: adds the round 29 rows (train, validation, test per
  fruit) to `metrics/metrics_all.csv`, which must already exist in the training folder. Test is end to end: a wrong fruit counts
  as wrong.
- `plot_epochs_r29.py`: the same five metrics for every epoch of the round 29
  banana, apple and tomato add-ons. It also writes `metrics/epochs_r29.csv`.

MAE and MSE count how many stages off a wrong answer is (for example, unripe
answered as ripe is 2 stages off). Answers outside the stage list are left out
of MAE and MSE.

All files are read from and written to `RIPEWISE_TRAINING_DIR` (default
`<repo>/models/training`): `metrics/metrics_all.csv`, `qwen-tune/lora_v6/`,
`qwen-tune/runs_v6/`, and the figures in `metrics/figures/`. Install the plot
library with `pip install -r requirements.txt`.
