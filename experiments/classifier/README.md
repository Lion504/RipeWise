# Banana ripeness classifier experiments

Small models that predict the ripeness stage of a banana photo (unripe, turning, ripe, overripe) and are cheap enough to run on an old phone.
Data: BananaImageBD v2 photos (256x256 JPEG, CC BY 4.0) with a fixed split file (`splits.csv`: train / val / test, plus rows excluded because
they are near copies of test photos). Photos are read from their original location and are never copied into the repository.
All large files (virtual environment, checkpoints, masks, evaluation sets, predictions, round notes) live outside the repository in
`$RIPEWISE_TRAINING_DIR/classifier/` (`OUT_DIR` in `common.py`). The round notes are in `ROUNDS.md` there.

Environment variables (read by `common.py`):
- `RIPEWISE_TRAINING_DIR`: data and output root. Default `<repo>/models/training`. `splits.csv` is read from this folder.
- `RIPEWISE_BANANA_DATASET`: the BananaImageBD folder. Default: the folder with the dataset's name at the repository root. A relative value is taken from the repository root. The photo paths in `splits.csv` are re-based onto this folder.

Dependencies: `requirements.txt` in this folder.

## The candidate (light-corrected measurement pipeline)
1. Shades-of-gray (p=6) colour correction of the whole photo.
2. Outline model: LRASPP MobileNetV3-large, 3.2M parameters, ONNX 12.9 MB, input 1x3x256x256 (ImageNet mean/std), output 2-class logits.
   Trained on pseudo-masks (offline Mask R-CNN "banana" detections, with a background-colour fallback for dark fruit) with the same background-paste augmentation as the classifier.
3. Peel measurements inside the outline: fraction green / yellow / brown, dark-spot count and area, green at the two ends, mean Lab colour, outline area (`features.py`, fixed thresholds).
4. Standardise + logistic regression (C=10), weights in `candidate_lr.json`.

Files: `ckpt/seg_lraspp.onnx` (also `.pt`), `ckpt/candidate_lr.json`. Input: an RGB photo. Output: stage, four probabilities and the 11 measured numbers.
`ripeness_ref.py` is a plain port-ready implementation (numpy + onnxruntime only); `parity_test.py` checks it against the full pipeline on all test photos.
Cost: about 3.2M parameters, 13 MB, about 11 ms (onnxruntime, 1 thread, Mac) for the outline plus about 9 ms for correction and measurement in numpy.
Also tried: MobileNetV3-large classifier with background and light-shift augmentation (4.2M parameters, 16.8 MB), a distilled version, and a probability average of the two (`fusion.py`).

## Environment
Python 3.12 venv with torch, torchvision, timm, scikit-learn, scipy, onnx, onnxruntime, pillow, numpy, pandas. Set `HF_HOME` and `TORCH_HOME` to folders under `OUT_DIR` before the first run (pretrained weights are ImageNet / COCO weights from timm and torchvision).

## Train (run from this folder, one job at a time)
```
python make_masks.py        # offline pseudo-masks with Mask R-CNN (class banana); big model, offline only
python fill_masks.py        # background-colour fallback masks where no banana was found
python hardset.py           # fixed altered evaluation sets: bg, wb, blur   (val and test)
python hardset.py bgnew     # backgrounds from real photos (needs jpg files in $OUT/bgnew_src)
python extra_sets.py        # bg_new2 (other real photos, $OUT/bgnew2_src) and the framing sets
python segment.py           # outline model
python pipeline2.py         # fits and selects the measurement model on val; writes feature caches
python export_models.py     # candidate ONNX + JSON
python train.py --model mobilenetv3_large_100 --bgaug 0.6 --tag NAME [--wb 0.5 --teachers a,b,c]   # CNN classifiers
```
## Evaluate
```
python evalsets.py val|test          # CNN classifiers on clean, bg, bg_new, wb, blur
python fusion.py                     # distilled CNN, fusion weight chosen on val, then test
python eval_r5.py                    # bg_new2 and framing sets
python eval6.py val                  # round 6 comparison of the candidate with the crop-pass variants (val only)
python cv_pipeline.py                # grouped 5-fold cross-validation of the whole pipeline
python parity_test.py                # reference implementation against the full pipeline (100% label match)
python evaluate.py --tag NAME --split test --onnx --hard   # ONNX export check for a classifier
```
Rule used throughout: choose settings only on val (or cross-validation inside train); test is scored once for the chosen configuration. The augmented copies are made with fixed seeds, and none of the evaluation images or their transform parameters is used in training.

## Known limits
- One photo source: studio-like single-banana photos from one dataset; no phone-camera photos have been checked. Labels are the dataset authors' folder names and the turning/ripe boundary is fuzzy (most remaining errors are ripe vs turning).
- Near-duplicate photos exist across splits even after the near-copy exclusion (same banana from another angle), so clean accuracy is optimistic.
- Backgrounds and light changes in the evaluation are synthetic (pasted photos, colour gains); the real-photo backgrounds are still paste-ups, not true scenes.
- The measurement model works mostly from mean peel colour inside the outline; spots and green/yellow fractions add little. Strong coloured light beyond the tested range is untested.
- Small bananas (20-40% of the frame) are poorly handled (about 54% on the test framing set). An outline model trained with scale/position/two-banana augmentation plus a crop-to-outline second pass (`segment.py --aug v2`, `crop_pipeline.py`, `eval6.py`) did not help on val and was not adopted; a banana cut by the frame edge is mostly fine; with two bananas only the larger outline is measured.
- Dark overripe fruit is missed by the offline mask model (about 85% of its failures); the outline model was trained on fallback masks for them, which sometimes include shadow.
