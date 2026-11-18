"""Round 7 probe: can a linear classifier on B1's frozen vision output separate the apple / tomato stages?
Mean-pooled image tokens after the merger (the tokens the language model sees) and, as a second probe,
before the merger. Same prep_image as training. Fit on train crops, C chosen by 5-fold CV on train, scored on val."""

import json
import time

import data_v5 as D
import numpy as np
import torch
from common import OUT, load_model
from PIL import Image
from produce_common import STAGES
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

model, proc = load_model(dtype=torch.float32)
model.eval()
vis = model.model.visual
pre = {}
hook = vis.merger.register_forward_hook(
    lambda m, i, o: pre.__setitem__("x", i[0].detach())
)


def feats(path):
    img = D.prep_image(Image.open(path).convert("RGB"))
    inp = proc(
        text=["<|vision_start|><|image_pad|><|vision_end|>"],
        images=[img],
        return_tensors="pt",
    )
    with torch.no_grad():
        out = model.model.get_image_features(
            inp["pixel_values"].to("mps"), inp["image_grid_thw"].to("mps")
        )
    post = (
        out[0]
        if isinstance(out, (tuple, list))
        else out.pooler_output
        if hasattr(out, "pooler_output")
        else out
    )
    post = post[0] if isinstance(post, (tuple, list)) else post
    return post.float().mean(0).cpu().numpy(), pre["x"].float().mean(0).cpu().numpy()


def collect(rows):
    P, Q = [], []
    for s in rows:
        a, b = feats(s[0])
        P.append(a)
        Q.append(b)
    return np.array(P), np.array(Q)


res = {}
vs = D.val_sets()
for name in ["apple", "tomato"]:
    tr = D.fruit_rows(name, "train")
    va = vs[name]
    t0 = time.time()
    Ptr, Qtr = collect(tr)
    Pva, Qva = collect(va)
    ytr = np.array([s[3] for s in tr])
    yva = np.array([s[3] for s in va])
    print(
        name, "features", Ptr.shape, Qtr.shape, round(time.time() - t0), "s", flush=True
    )
    for tag, (A, B) in {"post_merger": (Ptr, Pva), "pre_merger": (Qtr, Qva)}.items():
        best = None
        for C in [0.001, 0.01, 0.1, 1, 10]:
            clf = make_pipeline(
                StandardScaler(),
                LogisticRegression(C=C, max_iter=3000, class_weight="balanced"),
            )
            cv = cross_val_score(
                clf, A, ytr, cv=StratifiedKFold(5, shuffle=True, random_state=0)
            ).mean()
            if best is None or cv > best[0]:
                best = (cv, C)
        clf = make_pipeline(
            StandardScaler(),
            LogisticRegression(C=best[1], max_iter=3000, class_weight="balanced"),
        ).fit(A, ytr)
        pred = clf.predict(B)
        per = {
            st: [int(((pred == st) & (yva == st)).sum()), int((yva == st).sum())]
            for st in STAGES[name]
        }
        res[f"{name}_{tag}"] = {
            "cv": round(best[0], 3),
            "C": best[1],
            "val_correct": int((pred == yva).sum()),
            "val_n": len(yva),
            "per_stage": per,
        }
        print(name, tag, res[f"{name}_{tag}"], flush=True)
json.dump(res, open(OUT / "probe_r7.json", "w"), indent=1)
