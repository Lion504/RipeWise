"""Round 6: choose between pipelines A (round 5 candidate), B (new outline model + crop pass), C (new outline model, no crop) on val;
then score the chosen one on test, all versions, once.   usage: python eval6.py val | python eval6.py test A|B|C"""

import os
import sys

import bgaug
import candidate as cd
import crop_pipeline as cp
import numpy as np
import pandas as pd
import pipeline2 as p2
import segment as sg
from common import CLASSES, OUT_DIR, report
from evalsets import get_sets
from hardset import HARD
from PIL import Image

KINDS = ["clean", "bg", "bg_new", "bg_new2", "wb", "blur", "small", "cut"]
FEAT = p2.FEAT


def framing(manifest, kind):
    m = pd.read_csv(f"{HARD}/{manifest}")
    m = m[m.kind == kind]
    return (
        [Image.open(f"{HARD}/{f}").convert("RGB") for f in m.file],
        m.label.map(CLASSES.index).to_numpy(),
        m,
    )


def sets_for(split):
    S = get_sets(split)
    if split == "val":
        S["small"] = framing("manifest_small2_val.csv", "small")[:2]
        S["cut"] = framing("manifest_framing_val.csv", "cut")[:2]
    else:
        for k in ("small", "cut", "two"):
            S[k] = framing("manifest_framing_test.csv", k)[:2]
    return S


def featurizer(name):
    if name == "A":
        seg = cd.load_seg()
        return lambda im: p2.feats_for(seg, im, 6)
    seg = cd.load_seg(f"{OUT_DIR}/ckpt/seg_lraspp_v2.pt")
    return lambda im: cp.feats_crop(seg, im, crop=(name == "B"))


def fit(name, fe):
    if name == "A":
        return cd.candidate_from_cache()
    f = f"{FEAT}/r6_{name}_train.npz"
    if os.path.exists(f):
        d = np.load(f)
        return cd.fit_lr(d["X"], d["y"])
    ti, tm, ids = sg.load_masks("train")
    lab = pd.read_csv(sg.SPLITS).set_index("image_id").label
    y = np.array([CLASSES.index(lab[i]) for i in ids])
    rng = np.random.default_rng(21)
    oth = (ti, tm, list(y))
    Xs = [fe(ti)]
    for c in range(2):
        Xs.append(
            fe(
                [
                    sg.paste_aug2(i, m, rng, oth, y[k], p=1.0, two=False)[0]
                    for k, (i, m) in enumerate(zip(ti, tm))
                ]
            )
        )
    Xs.append(
        fe(
            [
                Image.fromarray(
                    np.clip(
                        np.asarray(i, np.float32)
                        * bgaug.kelvin_gains(
                            float(np.exp(rng.uniform(np.log(3000), np.log(7500))))
                        )[None, None],
                        0,
                        255,
                    ).astype(np.uint8)
                )
                for i in ti
            ]
        )
    )
    X = np.concatenate(Xs)
    yy = np.tile(y, 4)
    np.savez(f, X=X, y=yy)
    return cd.fit_lr(X, yy)


def score(fe, clf, S, kinds, split, name=None):
    r = {}
    for k in kinds:
        im, y = S[k]
        p = clf.predict_proba(fe(im))
        r[k] = (int((p.argmax(1) == y).sum()), len(y))
        if name:
            save_preds_one(name, split, k, p, y)
    return r


def save_preds_one(name, split, k, p, y):
    os.makedirs(f"{OUT_DIR}/preds", exist_ok=True)
    pd.DataFrame(
        {
            "label": [CLASSES[i] for i in y],
            "pred": [CLASSES[i] for i in p.argmax(1)],
            **{"p_" + c: p[:, i] for i, c in enumerate(CLASSES)},
        }
    ).to_csv(f"{OUT_DIR}/preds/r6_{name}_{split}_{k}.csv", index=False)


if __name__ == "__main__":
    mode = sys.argv[1]
    if mode == "val":
        S = sets_for("val")
        best = None
        for name in ("A", "B", "C"):
            fe = featurizer(name)
            clf = fit(name, fe)
            r = score(fe, clf, S, KINDS, "val")
            comb = float(np.mean([r[k][0] / r[k][1] for k in KINDS]))
            print(
                f"val {name}: "
                + " ".join(f"{k} {r[k][0]}/{r[k][1]}" for k in KINDS)
                + f" comb {comb:.3f}",
                flush=True,
            )
            if best is None or comb > best[0]:
                best = (comb, name)
        print("SELECTED on val:", best[1], f"(comb {best[0]:.3f})")
    else:
        name = sys.argv[2]
        S = sets_for("test")
        fe = featurizer(name)
        clf = fit(name, fe)
        kinds = KINDS + ["two"]
        r = score(fe, clf, S, kinds, "test", name)
        print(f"TEST {name}: " + " ".join(f"{k} {r[k][0]}/{r[k][1]}" for k in kinds))
        for k in ("clean", "small", "bg_new"):
            im, y = S[k]
            report(y, clf.predict_proba(fe(im)).argmax(1), f"{name} test {k}")
        im, y = S["two"]
        p = clf.predict_proba(fe(im)).argmax(1)
        yr = (
            pd.read_csv(f"{HARD}/manifest_framing_test.csv")
            .query("kind=='two'")
            .label_right.map(CLASSES.index)
            .to_numpy()
        )
        print(
            f"two: left-label {int((p == y).sum())}/80, right-label {int((p == yr).sum())}/80"
        )
