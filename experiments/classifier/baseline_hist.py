"""Colour-histogram (HSV + Lab) features + logistic regression.
C is chosen on val; test is evaluated once for the chosen C."""

import numpy as np
from common import load_images, load_split, report
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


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


def feats(img):
    img = img.resize((128, 128))
    hsv = np.asarray(img.convert("HSV")).reshape(-1, 3).astype(float)
    lab = rgb2lab(np.asarray(img).astype(float)).reshape(-1, 3)
    out = []
    for arr, rng in ((hsv, [(0, 256)] * 3), (lab, [(0, 100), (-60, 80), (-60, 100)])):
        for c in range(3):
            h, _ = np.histogram(arr[:, c], bins=16, range=rng[c])
            out.append(h / len(arr))
        out.append(arr.mean(0))
        out.append(arr.std(0))
    return np.concatenate(out)


def main():
    X = {}
    Y = {}
    for s in ("train", "val", "test"):
        p, y, _ = load_split(s)
        X[s] = np.stack([feats(i) for i in load_images(p)])
        Y[s] = y
    best = None
    for C in (0.01, 0.1, 1, 10, 100):
        clf = make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000))
        clf.fit(X["train"], Y["train"])
        acc = (clf.predict(X["val"]) == Y["val"]).mean()
        print(f"C={C} val acc {acc:.4f}")
        if best is None or acc > best[0]:
            best = (acc, C, clf)
    acc, C, clf = best
    print("chosen C", C)
    report(Y["val"], clf.predict(X["val"]), "hist-LR val")
    report(Y["test"], clf.predict(X["test"]), "hist-LR test")


if __name__ == "__main__":
    main()
