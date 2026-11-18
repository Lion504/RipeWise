"""Measurement models (logistic regression, small tree) on the outline colour numbers; selection on val; test once. Then fusion with the CNN."""

import os

import features as ft
import numpy as np
import pandas as pd
from paths import OUT, PREDS
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix, f1_score
from sklearn.model_selection import GroupKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier, export_text

CL = ["green", "half-ripe", "fully-ripe"]
PRED = PREDS
df = pd.read_csv(f"{OUT}/outline_manifest.csv")
y = df["class"].map(CL.index).to_numpy()
sp = df.split.to_numpy()
tr, va, te = sp == "train", sp == "val", sp == "test"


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


def design(F, gy, yr):
    return np.hstack([F["base"], np.stack([ft.fractions(h, gy, yr) for h in F["hue"]])])


best = None
for var in ("none", "sog6"):
    F = np.load(f"{OUT}/feat_{var}.npz")
    top = None
    for gy in (55, 65, 75, 85):
        for yr in (10, 20, 30, 40):
            X = design(F, gy, yr)
            s = cross_val_score(
                make_pipeline(StandardScaler(), LogisticRegression(C=1, max_iter=3000)),
                X[tr],
                y[tr],
                groups=df.group[tr],
                cv=GroupKFold(5),
            ).mean()
            if top is None or s > top[0]:
                top = (s, gy, yr)
    print(
        f"{var}: fitted hue boundaries on train (grouped CV acc {top[0]:.3f}): green >= {top[1]} deg, yellow-orange {top[2]}-{top[1]}, red < {top[2]}"
    )
    X = design(F, top[1], top[2])
    cands = [
        (
            f"logreg C{C}",
            make_pipeline(StandardScaler(), LogisticRegression(C=C, max_iter=5000)),
        )
        for C in (0.03, 0.1, 0.3, 1, 3, 10)
    ]
    cands += [
        (
            f"tree d{d} leaf{leaf}",
            DecisionTreeClassifier(max_depth=d, min_samples_leaf=leaf, random_state=0),
        )
        for d in (2, 3, 4)
        for leaf in (10, 30)
    ]
    for name, clf in cands:
        clf.fit(X[tr], y[tr])
        a = (clf.predict(X[va]) == y[va]).mean()
        print(f"val {var} {name}: {a:.4f}")
        fam = name.split()[0]
        if best is None:
            best = {}
        if (fam,) not in best or a > best[(fam,)][0]:
            best[(fam,)] = (a, var, name, clf, X)
cols = ft.BASE + ["frac_green", "frac_yellow_orange", "frac_red"]
res = {}
for (fam,), (a, var, name, clf, X) in best.items():
    print(f"\nSELECTED {fam} on val: {var} {name} (val acc {a:.4f})")
    rep(f"{name} val", y[va], clf.predict(X[va]))
    rep(f"{name} TEST", y[te], clf.predict(X[te]))
    pv, pt = clf.predict_proba(X[va]), clf.predict_proba(X[te])
    res[fam] = (pv, pt)
    save(f"meas_{fam}", "val", pv)
    save(f"meas_{fam}", "test", pt)
    if fam == "logreg":
        co = np.abs(clf[-1].coef_).mean(0)
        order = np.argsort(-co)[:10]
        print(
            "largest standardised LR weights (mean |coef| over classes):",
            [(cols[i], round(float(co[i]), 2)) for i in order],
        )
    else:
        print(export_text(clf, feature_names=cols, show_weights=True))
        imp = clf.feature_importances_
        print(
            "tree importances:",
            [(cols[i], round(float(imp[i]), 2)) for i in np.argsort(-imp)[:6]],
        )
        print("depth", clf.get_depth())


# fusion with the CNN (probabilities from the produce folder; newest preds that exist)
def load_cnn(prefix):
    out = {}
    for s in ("val", "test"):
        f = (
            f"{PRED}/{prefix}_{s}_preds.csv"
            if prefix == "tomato"
            else f"{PRED}/{prefix}_{s}.csv"
        )
        if not os.path.exists(f):
            return None
        d = pd.read_csv(f).set_index("crop_path")
        m = sp == s
        out[s] = d.loc[
            df.crop_path[m], ["p_green", "p_half-ripe", "p_fully-ripe"]
        ].to_numpy()
    return out


for cnn_name in ("tomato", "tomato_r3"):
    C = load_cnn(cnn_name)
    if C is None:
        print(f"\n(no {cnn_name} preds found)")
        continue
    rep(f"CNN {cnn_name} val", y[va], C["val"].argmax(1))
    rep(f"CNN {cnn_name} TEST", y[te], C["test"].argmax(1))
    for fam in ("logreg", "tree"):
        pv, pt = res[fam]
        grid = {
            w: (w * C["val"] + (1 - w) * pv).argmax(1) for w in np.arange(0.1, 1.0, 0.1)
        }
        accs = {round(w, 1): (p == y[va]).mean() for w, p in grid.items()}
        w = max(accs, key=lambda k: (accs[k], -abs(k - 0.5)))
        print(
            f"\nfusion {cnn_name} + {fam}: val acc by weight on CNN {accs}; chosen w={w}"
        )
        fv, ft_ = w * C["val"] + (1 - w) * pv, w * C["test"] + (1 - w) * pt
        rep(f"fusion {cnn_name}+{fam} val", y[va], fv.argmax(1))
        rep(f"fusion {cnn_name}+{fam} TEST", y[te], ft_.argmax(1))
        save(f"fusion_{cnn_name}_{fam}", "val", fv)
        save(f"fusion_{cnn_name}_{fam}", "test", ft_)
