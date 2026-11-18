"""Colour measurements of a tomato inside its outline (after optional shades-of-gray correction of the whole crop)."""

import cv2
import numpy as np
from scipy import ndimage

BASE = (
    ["L", "a", "b", "L_sd", "a_sd", "b_sd", "S", "V", "S_sd", "lowsat"]
    + [f"hue{30 * i}-{30 * i + 30}" for i in range(12)]
    + ["core_rim_L", "core_rim_a", "core_rim_b", "highlight", "area"]
)


def shades_of_gray(rgb, p=6):
    f = rgb.astype(np.float32) / 255
    e = (f.reshape(-1, 3) ** p).mean(0) ** (1 / p)
    g = e.mean() / np.maximum(e, 1e-3)
    return (np.clip(f * g, 0, 1) * 255).astype(np.uint8)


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


def measure(rgb, mask, correct=True):
    """Returns (base feature vector, 360-bin hue histogram of saturated fruit pixels as a fraction of the outline)."""
    if correct:
        rgb = shades_of_gray(rgb)
    inner = ndimage.binary_erosion(mask, iterations=2)
    if inner.sum() < 100:
        inner = mask
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    h, s, v = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
    lab = rgb2lab(rgb.astype(np.float32))
    n = inner.sum()
    sat = inner & (s >= 0.2) & (v >= 0.15)
    hh = np.bincount(np.minimum(h[sat].astype(int), 359), minlength=360) / n
    h12 = np.array([hh[30 * i : 30 * i + 30].sum() for i in range(12)])
    dist = ndimage.distance_transform_edt(inner)
    core = inner & (dist > 0.5 * dist.max())
    rim = inner & ~core
    if rim.sum() == 0 or core.sum() == 0:
        core = rim = inner
    cr = [lab[..., c][core].mean() - lab[..., c][rim].mean() for c in range(3)]
    base = [
        *[lab[..., c][inner].mean() for c in range(3)],
        *[lab[..., c][inner].std() for c in range(3)],
        s[inner].mean(),
        v[inner].mean(),
        s[inner].std(),
        1 - sat.sum() / n,
        *h12,
        *cr,
        (inner & (v > 0.95) & (s < 0.2)).sum() / n,
        mask.mean(),
    ]
    return np.array(base), hh


def fractions(hh, h_gy, h_yr):
    """green = hue in [h_gy, 170), yellow-orange = [h_yr, h_gy), red = below h_yr or at/above 340 (fractions of the outline)."""
    return np.array(
        [hh[h_gy:170].sum(), hh[h_yr:h_gy].sum(), hh[:h_yr].sum() + hh[340:].sum()]
    )


EXT = (
    [f"ab{i}_{j}" for i in range(6) for j in range(6)]
    + ["ctx_L", "ctx_a", "ctx_b"]
    + [f"ctx_hue{30 * i}" for i in range(12)]
    + ["ctx_area"]
)


def measure_ext(rgb, mask, correct=True):
    """Extra numbers: 6x6 histogram of (a, b) colour inside the outline, and colour of everything OUTSIDE the outline (neighbouring fruit, leaves)."""
    if correct:
        rgb = shades_of_gray(rgb)
    inner = ndimage.binary_erosion(mask, iterations=2)
    if inner.sum() < 100:
        inner = mask
    lab = rgb2lab(rgb.astype(np.float32))
    hsv = cv2.cvtColor(rgb, cv2.COLOR_RGB2HSV).astype(np.float32)
    H, _, _ = np.histogram2d(
        lab[..., 1][inner], lab[..., 2][inner], bins=6, range=[[-40, 50], [0, 80]]
    )
    H = H.flatten() / inner.sum()
    out = ~ndimage.binary_dilation(mask, iterations=3)
    if out.sum() < 50:
        return np.concatenate([H, np.zeros(3 + 12 + 1)])
    sat = out & (hsv[..., 1] >= 51) & (hsv[..., 2] >= 38)
    hh = (
        np.bincount(np.minimum((hsv[..., 0][sat] * 2).astype(int), 359), minlength=360)
        / out.sum()
    )
    return np.concatenate(
        [
            H,
            [lab[..., c][out].mean() for c in range(3)],
            [hh[30 * i : 30 * i + 30].sum() for i in range(12)],
            [out.mean()],
        ]
    )
