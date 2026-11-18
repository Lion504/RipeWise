"""Parity test: reference implementation vs the full pipeline (torch outline model + scikit-learn regression) on every test image.
Requires a 100% label match."""

import sys
import time

import candidate as cd
import features as ft
import numpy as np
from common import CLASSES, OUT_DIR, load_images, load_split
from ripeness_ref import RipenessRef

paths, y, df = load_split("test")
imgs = load_images(paths)
seg = cd.load_seg()
clf = cd.candidate_from_cache()
full_meas = cd.measurements(seg, imgs)
full_p = clf.predict_proba(full_meas)
full = full_p.argmax(1)
ref = RipenessRef(
    f"{OUT_DIR}/ckpt/seg_lraspp.onnx", f"{OUT_DIR}/ckpt/candidate_lr.json"
)
t = time.time()
outs = [ref.classify(np.asarray(i)) for i in imgs]
dt = (time.time() - t) / len(imgs) * 1000
rl = np.array([CLASSES.index(o["stage"]) for o in outs])
rm = np.array([[o["measurements"][k] for k in ft.NAMES] for o in outs])
rp = np.array([[o["probs"][c] for c in CLASSES] for o in outs])
print(
    f"label match full pipeline vs reference: {(rl == full).sum()}/{len(full)}; reference accuracy {(rl == y).sum()}/80, full pipeline {(full == y).sum()}/80"
)
print(
    f"max |probability diff| {np.abs(rp - full_p).max():.4f}; median |feature diff| per feature:",
    dict(zip(ft.NAMES, np.median(np.abs(rm - full_meas), 0).round(4))),
)
print(
    "max |feature diff| per feature:",
    dict(zip(ft.NAMES, np.abs(rm - full_meas).max(0).round(3))),
)
print(f"reference time {dt:.0f} ms/image (python, 1 thread)")
sys.exit(0 if (rl == full).all() else 1)
