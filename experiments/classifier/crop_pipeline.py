"""Round 6 pipeline: correction -> outline -> crop to the outline's bounding box -> outline again on the crop -> measure.
The crop step is the numpy function in ripeness_ref.py, so the reference implementation matches exactly."""

import features as ft
import numpy as np
import pipeline2 as p2
import ripeness_ref as rr
import segment as sg
from PIL import Image

MARGIN = 0.15


def feats_crop(seg, imgs, crop=True, p=6, margin=MARGIN):
    cor = [p2.correct(i, p) for i in imgs]
    m1 = sg.segment(seg, cor)
    if crop:
        cor = [
            Image.fromarray(rr.crop_to_outline(np.asarray(i), m, margin))
            for i, m in zip(cor, m1)
        ]
        m1 = sg.segment(seg, cor)
    return np.stack([ft.measure(i, m) for i, m in zip(cor, m1)])
