"""Outline of the CENTRAL tomato in a crop (crops are centred on the annotated fruit with a 10% margin): GrabCut seeded by the centre.
Seeds: outside the inner 86% of the crop = background, inside = probably fruit, a small central ellipse = fruit. The blob that contains the
centre is kept and holes are filled; if the result is implausible (<12% or >92% of the crop) a central ellipse is used instead."""

import cv2
import numpy as np
from scipy import ndimage


def ellipse(h, w, fy, fx):
    yy, xx = np.mgrid[0:h, 0:w]
    return ((yy - h / 2) / (h * fy)) ** 2 + ((xx - w / 2) / (w * fx)) ** 2 <= 1


def central_outline(rgb, iters=6):
    h, w = rgb.shape[:2]
    scale = 192 / max(h, w) if max(h, w) > 192 else 1.0
    small = (
        cv2.resize(rgb, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        if scale < 1
        else rgb
    )
    sh, sw = small.shape[:2]
    m = np.full((sh, sw), cv2.GC_BGD, np.uint8)
    m[int(sh * 0.07) : int(sh * 0.93), int(sw * 0.07) : int(sw * 0.93)] = cv2.GC_PR_FGD
    m[ellipse(sh, sw, 0.14, 0.14)] = cv2.GC_FGD
    bg = np.zeros((1, 65))
    fg = np.zeros((1, 65))
    try:
        cv2.grabCut(
            cv2.cvtColor(small, cv2.COLOR_RGB2BGR),
            m,
            None,
            bg,
            fg,
            iters,
            cv2.GC_INIT_WITH_MASK,
        )
    except cv2.error:
        m[:] = cv2.GC_BGD
        m[ellipse(sh, sw, 0.4, 0.4)] = cv2.GC_FGD
    fgm = (m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)
    lab, n = ndimage.label(fgm)
    c = lab[sh // 2, sw // 2]
    out = ndimage.binary_fill_holes(lab == c) if c > 0 else np.zeros_like(fgm)
    if scale < 1:
        out = cv2.resize(
            out.astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST
        ).astype(bool)
    if not (0.12 < out.mean() < 0.92):
        out = ellipse(h, w, 0.42, 0.42)
    return out
