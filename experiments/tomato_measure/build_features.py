"""Measure every crop (with and without shades-of-gray correction); cache as npz in $OUT."""

import features as ft
import numpy as np
import pandas as pd
from paths import CROPS, OUT
from PIL import Image

df = pd.read_csv(f"{OUT}/outline_manifest.csv")
M = np.load(f"{OUT}/grabcut_masks.npz")
imgs = [np.asarray(Image.open(f"{CROPS}/{p}").convert("RGB")) for p in df.crop_path]
for name, corr in (("none", False), ("sog6", True)):
    B, H = [], []
    for im, p in zip(imgs, df.crop_path):
        b, h = ft.measure(im, M[p.replace("/", "|")], corr)
        B.append(b)
        H.append(h)
    np.savez(f"{OUT}/feat_{name}.npz", base=np.stack(B), hue=np.stack(H))
    print(name, "done", flush=True)
