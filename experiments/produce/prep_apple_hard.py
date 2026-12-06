"""Apple robustness data: box-free background patches from TRAIN photos only (crops/apple_bgpool), and
fixed-seed hard versions of the val and test crops (crops/apple_hard/<kind>/{val,test}/...; CSVs copied from crops/apple).
kinds: warm, cool (per-channel gain +-14%), blurjpeg (gaussian 1.2 + JPEG q50), paste (shrink to 60-80% and paste on a pool patch).
Pool patches 0..119 are used for training augmentation, 120..239 only for the 'paste' hard set."""

import io
import json
import random
import shutil
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image, ImageFilter

sys.path.insert(0, str(Path(__file__).parent))
import prep_lib as L
from paths import ROOT

R = Path(ROOT)
SRC = R / "data/apple_mendeley/dataset-20260508"
df = pd.read_csv(R / "crops/apple/crops.csv")
regions = {}
for s in ["train", "val", "test"]:
    for v in json.load(open(SRC / f"{s}.json")).values():
        for r in v["regions"]:
            sa = r["shape_attributes"]
            if "all_points_x" in sa:
                regions.setdefault(v["filename"], []).append(
                    (
                        min(sa["all_points_x"]),
                        min(sa["all_points_y"]),
                        max(sa["all_points_x"]),
                        max(sa["all_points_y"]),
                    )
                )
rng = random.Random(0)
pool = R / "crops/apple_bgpool"
pool.mkdir(exist_ok=True)
srcs = sorted(df[df.split == "train"].source_image.unique())
rng.shuffle(srcs)
n = 0
for src in srcs * 3:
    if n >= 240:
        break
    p = R / "data/apple_mendeley" / src
    with Image.open(p) as im:
        cb = L.content_box(im)
        bx = regions.get(p.name, [])
        for _ in range(40):
            s = rng.uniform(70, 130)
            if cb[2] - cb[0] < s + 2 or cb[3] - cb[1] < s + 2:
                continue
            x, y = rng.uniform(cb[0], cb[2] - s), rng.uniform(cb[1], cb[3] - s)
            if all(
                x + s <= b[0] or x >= b[2] or y + s <= b[1] or y >= b[3] for b in bx
            ):
                im.crop((int(x), int(y), int(x + s), int(y + s))).convert("RGB").resize(
                    (160, 160), Image.LANCZOS
                ).save(pool / f"bg_{n:04d}.jpg", quality=90)
                n += 1
                break
print("bg patches", n)
pool_hard = [Image.open(f).convert("RGB") for f in sorted(pool.glob("*.jpg"))[120:]]


def make(kind, im, r):
    if kind in ("warm", "cool"):
        k = 0.14 if kind == "warm" else -0.14
        a = np.asarray(im, np.float32) * np.array([1 + k, 1.0, 1 - k], np.float32)
        return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    if kind == "blurjpeg":
        b = io.BytesIO()
        im.filter(ImageFilter.GaussianBlur(1.2)).save(b, "JPEG", quality=50)
        b.seek(0)
        return Image.open(b).convert("RGB")
    bg = r.choice(pool_hard).resize(im.size, Image.BILINEAR).copy()
    s = r.uniform(0.6, 0.8)
    w, h = max(8, int(im.width * s)), max(8, int(im.height * s))
    bg.paste(
        im.resize((w, h), Image.BILINEAR),
        (r.randint(0, im.width - w), r.randint(0, im.height - h)),
    )
    return bg


for kind in ["warm", "cool", "blurjpeg", "paste"]:
    for sp in ["val", "test"]:
        d = df[df.split == sp]
        for i, p in enumerate(d.crop_path):
            out = R / "crops/apple_hard" / kind / p
            out.parent.mkdir(parents=True, exist_ok=True)
            make(
                kind,
                Image.open(R / "crops/apple" / p).convert("RGB"),
                random.Random(f"{kind}-{sp}-{i}"),
            ).save(out, quality=95)
        shutil.copy(
            R / f"crops/apple/{sp}.csv", R / "crops/apple_hard" / kind / f"{sp}.csv"
        )
print("done")
