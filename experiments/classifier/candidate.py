"""The banana candidate (settings fixed in round 4): shades-of-gray p=6 -> outline model -> peel measurements -> logistic regression C=10.
The regression is refit from the cached training features (deterministic), and its scaler/weights are exported as JSON."""

import json

import features as ft
import numpy as np
import pipeline2 as p2
import segment as sg
import torch
from common import OUT_DIR
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

LR_JSON = f"{OUT_DIR}/ckpt/candidate_lr.json"


def load_seg(path=None):
    m = sg.make_model(False)
    m.load_state_dict(torch.load(path or sg.SEG_CKPT, map_location="cpu"))
    return m.to(sg.dev).eval()


def fit_lr(Xtr, ytr):
    return make_pipeline(StandardScaler(), LogisticRegression(C=10, max_iter=5000)).fit(
        Xtr, ytr
    )


def candidate_from_cache():
    d = np.load(f"{p2.FEAT}/r4_sog6.npz", allow_pickle=True)
    return fit_lr(d["Xtr"], d["ytr"])


def export_json(clf, path=LR_JSON):
    sc, lr = clf[0], clf[-1]
    json.dump(
        dict(
            classes=["unripe", "turning", "ripe", "overripe"],
            features=ft.NAMES,
            mean=sc.mean_.tolist(),
            scale=sc.scale_.tolist(),
            coef=lr.coef_.tolist(),
            intercept=lr.intercept_.tolist(),
            correction="shades_of_gray_p6",
        ),
        open(path, "w"),
    )


def prob_fn(seg, clf):
    def fn(imgs):
        return clf.predict_proba(p2.feats_for(seg, imgs, 6))

    return fn


def measurements(seg, imgs):
    return p2.feats_for(seg, imgs, 6)
