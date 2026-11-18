import numpy as np


def otsu(x, bins=128):
    h, e = np.histogram(x, bins=bins)
    h = h.astype(float)
    w = np.cumsum(h)
    m = np.cumsum(h * (e[:-1] + e[1:]) / 2)
    tot, mt = w[-1], m[-1]
    best, bt = -1, e[1]
    for i in range(bins - 1):
        w0, w1 = w[i], tot - w[i]
        if w0 == 0 or w1 == 0:
            continue
        m0, m1 = m[i] / w0, (mt - m[i]) / w1
        v = w0 * w1 * (m0 - m1) ** 2
        if v > best:
            best, bt = v, e[i + 1]
    return bt
