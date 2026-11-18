"""Segmenter masks -> peel measurements -> tree / logistic regression. Selection on val (mean of 5 accuracies); test scored once.
Per-photo numbers are saved to $OUT/features/features_all.csv."""

import os

import features as ft
import numpy as np
import pandas as pd
import segment as sg
import torch
from common import CLASSES, OUT_DIR, load_images, load_split, report
from evalsets import KINDS, get_sets
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier, export_text

FEAT = f"{OUT_DIR}/features"


def feats_for(seg, imgs):
    masks = sg.segment(seg, imgs)
    return np.stack([ft.measure(i, m) for i, m in zip(imgs, masks)]), masks


def main():
    os.makedirs(FEAT, exist_ok=True)
    seg = sg.make_model(False)
    seg.load_state_dict(torch.load(sg.SEG_CKPT, map_location="cpu"))
    seg.to(sg.dev).eval()
    # training features: clean + 2 background-pasted copies (same augmentation family as the classifier)
    p, y, df = load_split("train")
    imgs = load_images(p)
    rng = np.random.default_rng(5)
    Xs, Ys = [], []
    X, _ = feats_for(seg, imgs)
    Xs.append(X)
    Ys.append(y)
    for c in range(2):
        aug = [sg.paste_aug(i, np.ones((256, 256), bool), rng, p=1.0)[0] for i in imgs]
        X, _ = feats_for(seg, aug)
        Xs.append(X)
        Ys.append(y)
    Xtr, ytr = np.concatenate(Xs), np.concatenate(Ys)
    rows = []
    S = {}
    for split in ("val", "test"):
        sets = get_sets(split)
        S[split] = {}
        for k in KINDS:
            im, yy = sets[k]
            X, _ = feats_for(seg, im)
            S[split][k] = (X, yy)
            for xi, yi in zip(X, yy):
                rows.append([split, k, CLASSES[yi]] + xi.tolist())
    pd.DataFrame(rows, columns=["split", "kind", "label"] + ft.NAMES).to_csv(
        f"{FEAT}/features_all.csv", index=False
    )
    print("class means of features on clean train:")
    print(
        pd.DataFrame(Xs[0], columns=ft.NAMES)
        .groupby(np.array(CLASSES)[y])
        .mean()
        .loc[CLASSES]
        .round(3)
        .to_string()
    )

    def sc(clf, split):
        r = {
            k: (int((clf.predict(X) == yy).sum()), len(yy))
            for k, (X, yy) in S[split].items()
        }
        r["comb"] = float(np.mean([r[k][0] / r[k][1] for k in KINDS]))
        return r

    def fmt(r):
        return (
            " ".join(f"{k} {r[k][0]}/{r[k][1]}" for k in KINDS)
            + f" comb {r['comb']:.3f}"
        )

    cands = []
    for d in (2, 3, 4):
        for leaf in (5, 15, 30):
            cands.append(
                (
                    f"tree d{d} leaf{leaf}",
                    DecisionTreeClassifier(
                        max_depth=d, min_samples_leaf=leaf, random_state=0
                    ),
                )
            )
    for C in (0.1, 1, 10):
        cands.append(
            (
                f"logreg C{C}",
                make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000)),
            )
        )
    best = {"tree": None, "logreg": None}
    for name, clf in cands:
        clf.fit(Xtr, ytr)
        r = sc(clf, "val")
        print("val", name, fmt(r))
        fam = name.split()[0]
        if best[fam] is None or r["comb"] > best[fam][0]:
            best[fam] = (r["comb"], name, clf)
    out = {}
    for fam, (c, name, clf) in best.items():
        r = sc(clf, "test")
        print(f"TEST (selected {name}, val comb {c:.3f}): {fmt(r)}")
        out[fam] = r
        pr = {k: clf.predict(X) for k, (X, yy) in S["test"].items()}
        for k in KINDS:
            report(S["test"][k][1], pr[k], f"{name} test {k}") if k in (
                "clean",
                "bg_new",
            ) else None
        if fam == "tree":
            print(export_text(clf, feature_names=ft.NAMES, show_weights=True))
    return out


if __name__ == "__main__":
    main()
