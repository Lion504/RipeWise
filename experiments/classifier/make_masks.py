"""Offline pseudo-masks: COCO-trained Mask R-CNN (class 52 = banana) on every train/val/test photo.
The big model is used only here; masks are cached as PNGs. Photos with no banana detection are recorded as failures."""

import os

import numpy as np
import pandas as pd
import torch
from common import OUT_DIR, load_split
from PIL import Image
from torchvision.models.detection import (
    MaskRCNN_ResNet50_FPN_V2_Weights,
    maskrcnn_resnet50_fpn_v2,
)

MASKS = f"{OUT_DIR}/masks"


def main():
    os.makedirs(MASKS, exist_ok=True)
    torch.set_num_threads(4)
    w = MaskRCNN_ResNet50_FPN_V2_Weights.DEFAULT
    m = maskrcnn_resnet50_fpn_v2(
        weights=w, min_size=512, max_size=512, box_score_thresh=0.05
    ).eval()
    rows = []
    for split in ("val", "test", "train"):
        paths, y, df = load_split(split)
        for i, p in enumerate(paths):
            iid = df.image_id[i]
            fn = iid.replace("/", "_").replace(".jpg", ".png")
            img = (
                torch.from_numpy(np.asarray(Image.open(p).convert("RGB")).copy())
                .permute(2, 0, 1)
                .float()
                / 255
            )
            with torch.no_grad():
                o = m([img])[0]
            sel = (o["labels"] == 52).nonzero().flatten()
            if len(sel):
                k = sel[o["scores"][sel].argmax()]
                sc = float(o["scores"][k])
                mask = (o["masks"][k, 0] > 0.5).numpy()
            else:
                sc, mask = 0.0, np.zeros(img.shape[1:], bool)
            Image.fromarray((mask * 255).astype(np.uint8)).save(f"{MASKS}/{fn}")
            rows.append((split, iid, fn, sc, float(mask.mean())))
            if len(rows) % 50 == 0:
                print(len(rows), flush=True)
    pd.DataFrame(
        rows, columns=["split", "image_id", "file", "score", "area_frac"]
    ).to_csv(f"{MASKS}/manifest.csv", index=False)


if __name__ == "__main__":
    main()
