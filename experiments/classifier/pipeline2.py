"""Round 4 measurement pipeline: colour-constancy correction of the whole photo (gray-world or shades-of-gray p=6),
then segment + measure, then tree / logistic regression. Train on clean + background-pasted + Kelvin-shifted copies.
Select (correction, model) on val (mean of 5 accuracies); test is scored once for the selected measurement model."""

import os

import bgaug
import features as ft
import numpy as np
import pandas as pd
import segment as sg
import torch
from common import CLASSES, OUT_DIR, load_images, load_split
from evalsets import fmt, get_sets, save_preds, score_probs
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier, export_text

FEAT = f"{OUT_DIR}/features"


def correct(img, p):
    """Shades-of-gray illuminant estimate (p=1 is gray-world); rescale channels so the estimate becomes neutral."""
    a = np.asarray(img.convert("RGB").resize((256, 256)), np.float32) / 255
    e = (a.reshape(-1, 3) ** p).mean(0) ** (1 / p)
    g = e.mean() / np.maximum(e, 1e-3)
    return Image.fromarray((np.clip(a * g, 0, 1) * 255).astype(np.uint8))


def feats_for(seg, imgs, p):
    cor = [correct(i, p) for i in imgs]
    masks = sg.segment(seg, cor)
    return np.stack([ft.measure(i, m) for i, m in zip(cor, masks)])


def build(seg, p, tag):
    f = f"{FEAT}/r4_{tag}.npz"
    if os.path.exists(f):
        d = np.load(f, allow_pickle=True)
        return d["Xtr"], d["ytr"], d["S"].item()
    pth, y, _ = load_split("train")
    imgs = load_images(pth)
    rng = np.random.default_rng(11)
    Xs, Ys = [feats_for(seg, imgs, p)], [y]
    for c in range(2):
        Xs.append(
            feats_for(
                seg,
                [
                    sg.paste_aug(
                        i.resize((256, 256)), np.ones((256, 256), bool), rng, p=1.0
                    )[0]
                    for i in imgs
                ],
                p,
            )
        )
        Ys.append(y)
    wbimgs = [
        Image.fromarray(
            np.clip(
                np.asarray(i.resize((256, 256)), np.float32)
                * bgaug.kelvin_gains(
                    float(np.exp(rng.uniform(np.log(3000), np.log(7500))))
                )[None, None],
                0,
                255,
            ).astype(np.uint8)
        )
        for i in imgs
    ]
    Xs.append(feats_for(seg, wbimgs, p))
    Ys.append(y)
    S = {
        sp: {k: (feats_for(seg, im, p), yy) for k, (im, yy) in get_sets(sp).items()}
        for sp in ("val", "test")
    }
    Xtr, ytr = np.concatenate(Xs), np.concatenate(Ys)
    np.savez(f, Xtr=Xtr, ytr=ytr, S=np.array(S, dtype=object))
    return Xtr, ytr, S


def main():
    os.makedirs(FEAT, exist_ok=True)
    seg = sg.make_model(False)
    seg.load_state_dict(torch.load(sg.SEG_CKPT, map_location="cpu"))
    seg.to(sg.dev).eval()
    best = None
    for tag, p in (("gw", 1), ("sog6", 6)):
        Xtr, ytr, S = build(seg, p, tag)
        cands = [
            (
                f"tree d{d} leaf{leaf}",
                DecisionTreeClassifier(
                    max_depth=d, min_samples_leaf=leaf, random_state=0
                ),
            )
            for d in (3, 4)
            for leaf in (5, 15, 30)
        ]
        cands += [
            (
                f"logreg C{C}",
                make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000)),
            )
            for C in (0.1, 1, 10)
        ]
        for name, clf in cands:
            clf.fit(Xtr, ytr)
            pv = {k: clf.predict_proba(X) for k, (X, _) in S["val"].items()}
            r = score_probs(pv, "val")
            print(f"val {tag} {name}: {fmt(r)}", flush=True)
            if best is None or r["comb"] > best[0]:
                best = (r["comb"], tag, name, clf, S)
    comb, tag, name, clf, S = best
    print(f"SELECTED on val: {tag} {name} (val comb {comb:.3f})")
    probs = {
        sp: {k: clf.predict_proba(X) for k, (X, _) in S[sp].items()}
        for sp in ("val", "test")
    }
    r = score_probs(probs["test"], "test")
    print(f"TEST {tag} {name}: {fmt(r)}")
    save_preds(f"meas_{tag}_{name.replace(' ', '_')}", "test", probs["test"])
    save_preds(f"meas_{tag}_{name.replace(' ', '_')}", "val", probs["val"])
    np.savez(
        f"{FEAT}/r4_selected_probs.npz",
        name=f"{tag} {name}",
        val=np.array(probs["val"], dtype=object),
        test=np.array(probs["test"], dtype=object),
    )
    if name.startswith("tree"):
        print(export_text(clf, feature_names=ft.NAMES, show_weights=True))
    else:
        lr = clf[-1]
        print(
            "LR coefficients (standardised features; rows unripe/turning/ripe/overripe):"
        )
        print(
            pd.DataFrame(lr.coef_, index=CLASSES, columns=ft.NAMES).round(2).to_string()
        )


if __name__ == "__main__":
    main()
