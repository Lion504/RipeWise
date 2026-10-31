# Evaluation evidence

This folder separates software checks from model accuracy and phone testing. A passing mock test does **not** validate fruit assessment.

- `test-cases.csv`: manual acceptance scenarios to run on your phone and laptop.
- `results/`: ignored local raw results; keep approved summaries in `docs/TEST_RESULTS.md`.
- Store model name, quantization, prompt version, laptop/phone details, date, image source, split, and elapsed time for every model run.
- Start with 40 independent banana photos (10 each green, yellow, heavily spotted/overripe, and unclear/non-banana), used as a development benchmark. This is a collection target, not existing evidence. More nuanced ripeness labels can be added after annotation review.
- Split by physical fruit/bunch, capture session, and source before augmenting. Keep all frames of one fruit in the same split. Keep a separate untouched final test set.
- Report per-class precision/recall, macro F1, confusion matrix, abstention rate, and end-to-end p50/p95 latency. Include incorrect recommendations and poor-lighting failures. Model-generated confidence is not a calibrated probability.
- Ground truth is visible ripeness and visible defects, reviewed by humans. It is not laboratory proof of edibility, internal quality, or contamination.
