"""Peel measurements inside a banana mask. Fixed HSV thresholds (see THRESH), no learning here."""

import numpy as np
from scipy import ndimage

# hue in degrees, saturation/value in 0..1. Set once by looking at train-photo pixel statistics inside the pseudo-masks.
THRESH = dict(
    green_h=(65, 170),
    yellow_h=(30, 65),
    min_s=0.28,
    yellow_min_v=0.35,
    brown_v=0.30,
    brown_h=35,
    brown_max_v=0.65,
    spot_drop=0.12,
    spot_min_px=4,
    end_frac=0.2,
)
NAMES = [
    "green",
    "yellow",
    "brown",
    "spot_n",
    "spot_area",
    "end_green_mean",
    "end_green_max",
    "L",
    "a",
    "b",
    "area",
]


def rgb2lab(a):
    a = a / 255.0
    a = np.where(a > 0.04045, ((a + 0.055) / 1.055) ** 2.4, a / 12.92)
    m = np.array(
        [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]
    )
    xyz = a @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack(
        [
            116 * f[..., 1] - 16,
            500 * (f[..., 0] - f[..., 1]),
            200 * (f[..., 1] - f[..., 2]),
        ],
        -1,
    )


def hsv(img):
    h = np.asarray(img.convert("HSV"), np.float32)
    return h[..., 0] * 360 / 255, h[..., 1] / 255, h[..., 2] / 255


def class_masks(h, s, v, t=THRESH):
    green = (
        (h >= t["green_h"][0]) & (h < t["green_h"][1]) & (s >= t["min_s"]) & (v > 0.2)
    )
    yellow = (
        (h >= t["yellow_h"][0])
        & (h < t["yellow_h"][1])
        & (s >= t["min_s"])
        & (v >= t["yellow_min_v"])
    )
    brown = (v < t["brown_v"]) | (
        (h < t["brown_h"]) & (s >= t["min_s"]) & (v < t["brown_max_v"])
    )
    return green, yellow, brown


def measure(img, mask, t=THRESH):
    img = img.resize((256, 256))
    mask = np.asarray(mask, bool)
    if mask.sum() < 200:
        mask = np.ones((256, 256), bool)  # segmenter found nothing: use the whole photo
    inner = ndimage.binary_erosion(mask, iterations=2)
    if inner.sum() < 100:
        inner = mask
    h, s, v = hsv(img)
    green, yellow, brown = class_masks(h, s, v, t)
    n = inner.sum()
    vb = ndimage.gaussian_filter(v, 5)
    dark = (v < vb - t["spot_drop"]) & ndimage.binary_erosion(inner, iterations=3)
    lab, k = ndimage.label(dark)
    sizes = ndimage.sum(dark, lab, range(1, k + 1)) if k else np.array([])
    big = sizes[sizes >= t["spot_min_px"]]
    ys, xs = np.nonzero(inner)
    pts = np.stack([xs, ys], 1).astype(float)
    pts -= pts.mean(0)
    ax = np.linalg.eigh(np.cov(pts.T))[1][:, -1]
    pr = pts @ ax
    lo, hi = np.quantile(pr, [t["end_frac"], 1 - t["end_frac"]])
    g = green[ys, xs]
    ends = [g[pr <= lo].mean(), g[pr >= hi].mean()]
    L = rgb2lab(np.asarray(img, np.float32))
    return np.array(
        [
            green[inner].mean(),
            yellow[inner].mean(),
            brown[inner].mean(),
            len(big),
            big.sum() / n,
            np.mean(ends),
            np.max(ends),
            L[..., 0][inner].mean(),
            L[..., 1][inner].mean(),
            L[..., 2][inner].mean(),
            mask.mean(),
        ]
    )
