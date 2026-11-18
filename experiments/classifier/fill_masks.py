"""Fallback pseudo-masks for photos where Mask R-CNN found no banana (mostly dark overripe fruit): distance from the
border colour in Lab, Otsu threshold, largest component, filled. Original detections are kept; fallbacks are listed in the manifest."""

import numpy as np
import pandas as pd
from common import OUT_DIR, read_splits
from features import rgb2lab
from PIL import Image
from scipy import ndimage
from skimage_free import otsu

MASKS = f"{OUT_DIR}/masks"
P = read_splits().set_index("image_id").path


def border_mask(img):
    lab = rgb2lab(np.asarray(img.convert("RGB"), np.float32))
    b = np.concatenate(
        [
            lab[:8].reshape(-1, 3),
            lab[-8:].reshape(-1, 3),
            lab[:, :8].reshape(-1, 3),
            lab[:, -8:].reshape(-1, 3),
        ]
    )
    d = np.linalg.norm(lab - np.median(b, 0), axis=2)
    d = ndimage.gaussian_filter(d, 1)
    m = d > max(otsu(d), 12)
    m = ndimage.binary_opening(m, iterations=2)
    lab_, n = ndimage.label(m)
    if n == 0:
        return np.zeros(m.shape, bool)
    m = lab_ == (np.argmax(ndimage.sum(m, lab_, range(1, n + 1))) + 1)
    return ndimage.binary_fill_holes(m)


if __name__ == "__main__":
    man = pd.read_csv(f"{MASKS}/manifest.csv")
    fb = []
    for i, r in man.iterrows():
        if r.score >= 0.5 and r.area_frac > 0.02:
            continue
        m = border_mask(Image.open(P[r.image_id]))
        Image.fromarray((m * 255).astype(np.uint8)).save(f"{MASKS}/{r.file}")
        man.loc[i, "area_frac"] = m.mean()
        man.loc[i, "score"] = 0.5
        fb.append(r.image_id)  # marked usable (fallback)
    man["fallback"] = man.image_id.isin(fb)
    man.to_csv(f"{MASKS}/manifest.csv", index=False)
    print(
        "fallback masks:",
        len(fb),
        man[man.fallback].split.value_counts().to_dict(),
        "label counts:",
        pd.Series([i.split("/")[0] for i in fb]).value_counts().to_dict(),
    )
