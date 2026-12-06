"""Round 3 tomato crops: same split / same boxes as crops/tomato, but
  crops/tomato_tight/      4% margin (less neighbouring fruit)
  crops/tomato_tightgrey/  4% margin, pixels outside the annotated box set to grey
plus crops/tomato_bgpool/  box-free background patches cut from TRAIN photos only (used for background-paste augmentation)."""

import random
import sys
from pathlib import Path

import pandas as pd
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import prep_lib as L
from paths import ROOT

R = Path(ROOT)
DATA, GREY, MARGIN = R / "data", (124, 116, 104), 0.04
df = pd.read_csv(R / "crops/tomato/crops.csv")
for name in ["tomato_tight", "tomato_tightgrey"]:
    (R / "crops" / name).mkdir(exist_ok=True)
rng = random.Random(0)
pool_dir = R / "crops/tomato_bgpool"
pool_dir.mkdir(exist_ok=True)
npool = 0
for src, g in df.groupby("source_image"):
    p = DATA / src
    with Image.open(p) as im:
        im.load()
        W, H = im.size
        for _, r in g.iterrows():
            b = tuple(float(v) for v in r.box.split(","))
            for name, grey in [("tomato_tight", False), ("tomato_tightgrey", True)]:
                c = L.crop_fruit(im, b, margin=MARGIN)
                if grey:  # grey everything outside the box; rebuild at crop resolution
                    w, h = b[2] - b[0], b[3] - b[1]
                    x0, y0 = (
                        max(0, int(b[0] - w * MARGIN)),
                        max(0, int(b[1] - h * MARGIN)),
                    )
                    x1, y1 = (
                        min(W, int(round(b[2] + w * MARGIN))),
                        min(H, int(round(b[3] + h * MARGIN))),
                    )
                    raw = im.crop((x0, y0, x1, y1)).convert("RGB")
                    canvas = Image.new("RGB", raw.size, GREY)
                    bx = (
                        int(b[0] - x0),
                        int(b[1] - y0),
                        int(round(b[2] - x0)),
                        int(round(b[3] - y0)),
                    )
                    canvas.paste(raw.crop(bx), bx[:2])
                    s = max(canvas.size)
                    if s > L.MAX_SIDE:
                        k = L.MAX_SIDE / s
                        canvas = canvas.resize(
                            (
                                max(1, round(canvas.width * k)),
                                max(1, round(canvas.height * k)),
                            ),
                            Image.LANCZOS,
                        )
                    c = canvas
                out = R / "crops" / name / r.crop_path
                out.parent.mkdir(parents=True, exist_ok=True)
                c.save(out, quality=92)
        # background patches from train photos only
        if g.split.iloc[0] == "train" and npool < 240 and rng.random() < 0.7:
            lab = (DATA / src).parent.parent / "labels" / (Path(src).stem + ".txt")
            boxes = []
            for line in lab.read_text().split("\n"):
                t = line.split()
                if len(t) == 5:
                    cx, cy, bw, bh = map(float, t[1:])
                    boxes.append(
                        (
                            (cx - bw / 2) * W,
                            (cy - bh / 2) * H,
                            (cx + bw / 2) * W,
                            (cy + bh / 2) * H,
                        )
                    )
            for _ in range(60):
                s = rng.uniform(0.15, 0.35) * min(W, H)
                x, y = rng.uniform(0, W - s), rng.uniform(0, H - s)
                if all(
                    x + s <= bb[0] or x >= bb[2] or y + s <= bb[1] or y >= bb[3]
                    for bb in boxes
                ):
                    im.crop((int(x), int(y), int(x + s), int(y + s))).convert(
                        "RGB"
                    ).resize((160, 160), Image.LANCZOS).save(
                        pool_dir / f"bg_{npool:04d}.jpg", quality=90
                    )
                    npool += 1
                    break
for name in ["tomato_tight", "tomato_tightgrey"]:
    d = df.copy()
    d["width"] = [Image.open(R / "crops" / name / p).width for p in d.crop_path]
    d["height"] = [Image.open(R / "crops" / name / p).height for p in d.crop_path]
    d.to_csv(R / "crops" / name / "crops.csv", index=False)
    for s in ["train", "val", "test"]:
        d[d.split == s].to_csv(R / "crops" / name / f"{s}.csv", index=False)
print("bg patches", npool)
