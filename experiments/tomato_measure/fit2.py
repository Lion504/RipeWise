"""Extended measurement variants (colour map inside the outline + context outside), chosen on val; test once for the val-chosen LR.
Also reports a boosted-tree ensemble as a reference that is not part of the phone budget. Then fusion with the CNN."""

import os

import features as ft
import numpy as np
import pandas as pd
from paths import OUT, PREDS
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, f1_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

CL = ["green", "half-ripe", "fully-ripe"]
PRED = PREDS
df = pd.read_csv(f"{OUT}/outline_manifest.csv")
y = df["class"].map(CL.index).to_numpy()
sp = df.split.to_numpy()
tr, va, te = sp == "train", sp == "val", sp == "test"
BOUND = {"none": (65, 30), "sog6": (55, 30)}


def rep(name, yy, pr):
    cm = confusion_matrix(yy, pr, labels=range(3))
    print(
        f"[{name}] acc {int((yy == pr).sum())}/{len(yy)} = {(yy == pr).mean():.4f} macroF1 {f1_score(yy, pr, average='macro'):.4f}; per-class "
        + ", ".join(f"{CL[i]} {cm[i, i]}/{cm[i].sum()}" for i in range(3))
        + f"\n  confusion {cm.tolist()}"
    )


def save(name, split, probs):
    m = sp == split
    out = pd.DataFrame(
        {
            "crop_path": df.crop_path[m],
            "label": [CL[i] for i in y[m]],
            "pred": [CL[i] for i in probs.argmax(1)],
        }
    )
    for i, c in enumerate(CL):
        out["p_" + c] = probs[:, i]
    out.to_csv(f"{OUT}/preds_{name}_{split}.csv", index=False)


names = {
    "A: colour numbers": slice(None, None),
}
best = None
hgb_best = None
for var in ("none", "sog6"):
    F = np.load(f"{OUT}/feat_{var}.npz")
    E = np.load(f"{OUT}/featext_{var}.npz")["ext"]
    gy, yr = BOUND[var]
    A = np.hstack([F["base"], np.stack([ft.fractions(h, gy, yr) for h in F["hue"]])])
    ab, ctx = E[:, :36], E[:, 36:]
    for vn, X in (
        ("A base", A),
        ("B +ab-map", np.hstack([A, ab])),
        ("C +context", np.hstack([A, ctx])),
        ("D +both", np.hstack([A, ab, ctx])),
    ):
        for C in (0.03, 0.1, 0.3, 1):
            clf = make_pipeline(
                StandardScaler(), LogisticRegression(C=C, max_iter=5000)
            ).fit(X[tr], y[tr])
            a = (clf.predict(X[va]) == y[va]).mean()
            print(f"val {var} {vn} logreg C{C}: {a:.4f}")
            if best is None or a > best[0]:
                best = (a, var, vn, C, clf, X)
        h = HistGradientBoostingClassifier(
            max_depth=3, max_iter=150, learning_rate=0.05, random_state=0
        ).fit(X[tr], y[tr])
        a = (h.predict(X[va]) == y[va]).mean()
        print(f"val {var} {vn} boosted trees: {a:.4f}")
        if hgb_best is None or a > hgb_best[0]:
            hgb_best = (a, var, vn, h, X)
a, var, vn, C, clf, X = best
print(f"\nSELECTED LR on val: {var} / {vn} / C{C} (val {a:.4f})")
rep("LR val", y[va], clf.predict(X[va]))
rep("LR TEST", y[te], clf.predict(X[te]))
pv, pt = clf.predict_proba(X[va]), clf.predict_proba(X[te])
save("meas_ext_logreg", "val", pv)
save("meas_ext_logreg", "test", pt)
a2, var2, vn2, h, X2 = hgb_best
print(f"\nboosted trees reference (val-chosen {var2} / {vn2}, val {a2:.4f})")
rep("boosted val", y[va], h.predict(X2[va]))
rep("boosted TEST", y[te], h.predict(X2[te]))
save("meas_boosted", "val", h.predict_proba(X2[va]))
save("meas_boosted", "test", h.predict_proba(X2[te]))
for cnn in ("tomato", "tomato_r3"):
    fs = {
        s: (
            f"{PRED}/{cnn}_{s}_preds.csv"
            if cnn == "tomato"
            else f"{PRED}/{cnn}_{s}.csv"
        )
        for s in ("val", "test")
    }
    if not all(os.path.exists(f) for f in fs.values()):
        print(f"(no {cnn} preds)")
        continue
    Cn = {
        s: pd.read_csv(fs[s])
        .set_index("crop_path")
        .loc[df.crop_path[sp == s], ["p_green", "p_half-ripe", "p_fully-ripe"]]
        .to_numpy()
        for s in fs
    }
    for nm, (qv, qt) in (
        ("ext logreg", (pv, pt)),
        ("boosted", (h.predict_proba(X2[va]), h.predict_proba(X2[te]))),
    ):
        accs = {
            round(w, 1): float(
                ((w * Cn["val"] + (1 - w) * qv).argmax(1) == y[va]).mean()
            )
            for w in np.arange(0.1, 1.0, 0.1)
        }
        w = max(accs, key=lambda k: (accs[k], -abs(k - 0.5)))
        print(
            f"\nfusion {cnn} + {nm}: val acc by CNN weight { {k: round(v, 3) for k, v in accs.items()} }; chosen w={w}"
        )
        fv, ftt = w * Cn["val"] + (1 - w) * qv, w * Cn["test"] + (1 - w) * qt
        rep(f"fusion {cnn}+{nm} val", y[va], fv.argmax(1))
        rep(f"fusion {cnn}+{nm} TEST", y[te], ftt.argmax(1))
        save(f"fusion_{cnn}_{nm.replace(' ', '_')}", "val", fv)
        save(f"fusion_{cnn}_{nm.replace(' ', '_')}", "test", ftt)
