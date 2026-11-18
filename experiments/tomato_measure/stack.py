"""Stacking check: a small logistic regression on [CNN log-probabilities, measurement log-probabilities], fitted on val only
(grouped 5-fold CV inside val to pick C), then scored on test once. The CNN's own train predictions are over-fitted, hence val is used."""

import numpy as np
import pandas as pd
from paths import OUT, PREDS
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix
from sklearn.model_selection import GroupKFold, cross_val_score

CL = ["green", "half-ripe", "fully-ripe"]
P = PREDS
pc = ["p_green", "p_half-ripe", "p_fully-ripe"]
man = pd.read_csv(f"{OUT}/outline_manifest.csv")


def load(split, meas):
    c = pd.read_csv(f"{P}/tomato_{split}_preds.csv")
    m = (
        pd.read_csv(f"{OUT}/preds_{meas}_{split}.csv")
        .set_index("crop_path")
        .loc[c.crop_path]
    )
    X = np.log(np.clip(np.hstack([c[pc].to_numpy(), m[pc].to_numpy()]), 1e-4, 1))
    y = c.label.map(CL.index).to_numpy()
    g = man.set_index("crop_path").loc[c.crop_path, "group"].to_numpy()
    return X, y, g, c.crop_path


for meas in ("meas_logreg", "meas_ext_logreg"):
    Xv, yv, gv, _ = load("val", meas)
    Xt, yt, _, ids = load("test", meas)
    best = None
    for C in (0.01, 0.03, 0.1, 0.3, 1, 3):
        s = cross_val_score(
            LogisticRegression(C=C, max_iter=2000), Xv, yv, groups=gv, cv=GroupKFold(5)
        ).mean()
        if best is None or s > best[0]:
            best = (s, C)
    clf = LogisticRegression(C=best[1], max_iter=2000).fit(Xv, yv)
    pt = clf.predict_proba(Xt)
    pr = pt.argmax(1)
    cm = confusion_matrix(yt, pr)
    print(
        f"stack with {meas}: val grouped-CV acc {best[0]:.4f} (C={best[1]}); TEST {int((pr == yt).sum())}/{len(yt)} = {(pr == yt).mean():.4f}; per-class {[int(cm[i, i]) for i in range(3)]}; confusion {cm.tolist()}"
    )
    out = pd.DataFrame(
        {"crop_path": ids, "label": [CL[i] for i in yt], "pred": [CL[i] for i in pr]}
    )
    out[pc] = pt
    out.to_csv(f"{OUT}/preds_stack_{meas}_test.csv", index=False)
