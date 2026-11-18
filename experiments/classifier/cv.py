"""5-fold stratified CV on train+val (excluded_near_test rows are never loaded)."""

import argparse

import numpy as np
import train as tr
from common import load_images, load_split, report
from sklearn.model_selection import StratifiedKFold


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model")
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--smooth", default="none")
    ap.add_argument("--hist", action="store_true")
    a = ap.parse_args()
    p, y, _ = load_split("trainval")
    imgs = load_images(p)
    pred = np.zeros_like(y)
    for f, (i, j) in enumerate(
        StratifiedKFold(5, shuffle=True, random_state=0).split(p, y)
    ):
        if a.hist:
            from baseline_hist import feats
            from sklearn.linear_model import LogisticRegression
            from sklearn.pipeline import make_pipeline
            from sklearn.preprocessing import StandardScaler

            X = np.stack([feats(im) for im in imgs])
            clf = make_pipeline(
                StandardScaler(), LogisticRegression(C=1, max_iter=5000)
            ).fit(X[i], y[i])
            pred[j] = clf.predict(X[j])
        else:
            m = tr.fit(
                a.model,
                [imgs[k] for k in i],
                y[i],
                a.epochs,
                a.lr,
                224,
                a.smooth,
                f,
                log=lambda s: None,
            )
            pred[j] = tr.predict(m, [imgs[k] for k in j], 224).argmax(1).numpy()
        print(f"fold {f}: {(pred[j] == y[j]).mean():.4f}", flush=True)
    report(y, pred, "5-fold CV " + ("hist-LR" if a.hist else a.model))


if __name__ == "__main__":
    main()
