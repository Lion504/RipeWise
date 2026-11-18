"""Compute GrabCut outlines for all train/val/test tomato crops and save them (npz) plus overlay sheets for a visual check."""

import numpy as np
import pandas as pd
from outline import central_outline
from paths import CROPS, OUT
from PIL import Image

rows = []
for sp in ("train", "val", "test"):
    d = pd.read_csv(f"{CROPS}/{sp}.csv")
    d["split"] = sp
    rows.append(d)
df = pd.concat(rows, ignore_index=True)
masks = {}
for i, p in enumerate(df.crop_path):
    masks[p] = central_outline(np.asarray(Image.open(f"{CROPS}/{p}").convert("RGB")))
    if i % 500 == 0:
        print(i, flush=True)
np.savez_compressed(
    f"{OUT}/grabcut_masks.npz", **{k.replace("/", "|"): v for k, v in masks.items()}
)
df["area_frac"] = [masks[p].mean() for p in df.crop_path]
df.to_csv(f"{OUT}/outline_manifest.csv", index=False)
print(df.groupby("split").area_frac.describe())
rng = np.random.default_rng(0)
sel = df.sample(40, random_state=0)
W = Image.new("RGB", (8 * 160, 5 * 160))
for i, p in enumerate(sel.crop_path):
    a = np.asarray(Image.open(f"{CROPS}/{p}").convert("RGB").resize((160, 160))).astype(
        float
    )
    m = (
        np.asarray(
            Image.fromarray(masks[p].astype(np.uint8) * 255).resize(
                (160, 160), Image.NEAREST
            )
        )
        > 127
    )
    edge = m ^ __import__("scipy.ndimage", fromlist=["x"]).binary_erosion(
        m, iterations=2
    )
    a[edge] = [255, 0, 255]
    W.paste(Image.fromarray(a.astype(np.uint8)), ((i % 8) * 160, (i // 8) * 160))
W.save(f"{OUT}/outline_check.png")
