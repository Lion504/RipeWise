"""Histogram+LR on clean and hard sets. C chosen on val (mean of clean/bg/bg_new/wb/blur); test scored once."""

import numpy as np
from baseline_hist import feats
from common import load_images, load_split
from hardset import load_hard
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler


def sets(split):
    p, y, _ = load_split(split)
    d = {"clean": (load_images(p), y)}
    d.update(load_hard(split))
    return {k: (np.stack([feats(i) for i in im]), yy) for k, (im, yy) in d.items()}


def score(clf, S):
    r = {k: float((clf.predict(X) == y).mean()) for k, (X, y) in S.items()}
    r["comb"] = float(np.mean([r[k] for k in ("clean", "bg", "bg_new", "wb", "blur")]))
    return r


p, y, _ = load_split("train")
Xtr = np.stack([feats(i) for i in load_images(p)])
V = sets("val")
best = None
for C in (0.01, 0.1, 1, 10):
    clf = make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000)).fit(
        Xtr, y
    )
    r = score(clf, V)
    print("C", C, "val", {k: round(v, 3) for k, v in r.items()})
    if best is None or r["comb"] > best[0]:
        best = (r["comb"], C, clf)
print("chosen C", best[1])
T = sets("test")
r = score(best[2], T)
print("test", {k: round(v, 3) for k, v in r.items()})
print(
    "test correct:",
    {k: int(round(r[k] * len(T[k][1]))) for k in T},
    {k: len(T[k][1]) for k in T},
)
