# Tomato ripeness from colour measurements

Same method as the banana candidate: light correction of the crop (shades-of-gray p=6, tried with and without), outline of the central fruit,
colour measurements inside the outline, logistic regression / small tree, optional probability average with the CNN.
Crops and split come from `experiments/produce` (read only); outputs are in `$RIPEWISE_TRAINING_DIR/produce/measure/` (default root `<repo>/models/training`, see `paths.py`).
Run in order from this folder (venv from `experiments/classifier`; its `requirements.txt` lists the packages):
```
python make_outlines.py        # GrabCut outline of the central fruit for every crop (+ outline_check.png)
python build_features.py       # colour measurements (and 360-bin hue histograms), with and without correction
python fit.py                  # hue boundaries fitted on train, LR and tree chosen on val, test once, fusion weight chosen on val
python build_features_ext.py && python fit2.py   # extended numbers (colour map, outside-the-fruit context), boosted-tree reference
python stack.py                # logistic regression stacked on CNN + measurement probabilities, fitted on val
```
Limits: the outline is a colour-based segmentation seeded at the crop centre; about a quarter of outlines are visibly wrong (leaf or neighbouring fruit merged or cut).
Green vs half-ripe labels overlap in colour, which caps every model near 85% on this data.
