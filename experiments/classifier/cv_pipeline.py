"""Grouped 5-fold cross-validation of the WHOLE candidate on train+val. Per fold: retrain the outline model and the logistic regression on
the training folds only; score the held-out fold on clean and on fixed-seed altered versions (bg, bg_new, bg_new2, wb, blur).
Near-duplicate photos (16x16 dHash, Hamming <= 24 of 256) are kept in the same fold. Candidate settings are not changed."""

import json

import bgaug
import candidate as cd
import numpy as np
import pandas as pd
import pipeline2 as p2
import segment as sg
import torch
from common import CLASSES, OUT_DIR, SPLITS_CSV, report
from extra_sets import crop_bg, real_bgs
from PIL import Image
from sklearn.model_selection import StratifiedGroupKFold

KINDS = ["clean", "bg", "bg_new", "bg_new2", "wb", "blur"]


def dhash(im):
    a = np.asarray(im.convert("L").resize((17, 16), Image.LANCZOS), np.float32)
    return (a[:, 1:] > a[:, :-1]).flatten()


def groups_of(imgs, thr=24):
    H = np.stack([dhash(i) for i in imgs])
    n = len(H)
    par = list(range(n))

    def f(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x

    d = (H[:, None, :] != H[None, :, :]).sum(2)
    for i, j in zip(*np.nonzero(np.triu(d <= thr, 1))):
        par[f(i)] = f(j)
    return np.array([f(i) for i in range(n)])


def versions(imgs, seed, s1, s2):
    rng = np.random.default_rng(seed)
    out = {k: [] for k in KINDS}
    names = list(bgaug.NAMED) + ["stripes", "noise"]
    for img in imgs:
        img = img.resize((256, 256))
        out["clean"].append(img)
        for c in range(2):
            nm = names[int(rng.integers(0, 7))]
            s = float(rng.uniform(0.5, 0.8))
            out["bg"].append(
                bgaug.paste_on_bg(img, rng, "solid", bgaug.NAMED[nm], s)
                if nm in bgaug.NAMED
                else bgaug.paste_on_bg(img, rng, nm, None, s)
            )
        for key, srcs in (("bg_new", s1), ("bg_new2", s2)):
            for c in range(2):
                bg = crop_bg(rng, srcs, img.size)
                sc = float(rng.uniform(0.5, 0.8))
                m = int(256 * sc)
                o = (256 - m) // 2
                bg.paste(img.resize((m, m), Image.BILINEAR), (o, o))
                out[key].append(bg)
        out["wb"] += [bgaug.white_balance(img, True), bgaug.white_balance(img, False)]
        out["blur"].append(bgaug.blur_jpeg(img))
    return out


def main():
    from sklearn.datasets import load_sample_images

    s1 = [Image.fromarray(a) for a in load_sample_images().images] + real_bgs(
        "bgnew_src"
    )
    s2 = real_bgs("bgnew2_src")
    ti, tm, tid = sg.load_masks("train")
    vi, vm, vid = sg.load_masks("val")
    imgs, ms, ids = ti + vi, tm + vm, tid + vid
    lab = pd.read_csv(SPLITS_CSV).set_index("image_id").label
    y = np.array([CLASSES.index(lab[i]) for i in ids])
    g = groups_of(imgs)
    print(
        f"photos {len(imgs)}, near-duplicate groups {len(set(g))}, largest group {np.bincount(np.unique(g, return_inverse=True)[1]).max()}",
        flush=True,
    )
    res = {k: [] for k in KINDS}
    clean_pred = np.zeros(len(y), int)
    rng = np.random.default_rng(3)
    for f, (tr, te) in enumerate(
        StratifiedGroupKFold(5, shuffle=True, random_state=0).split(imgs, y, g)
    ):
        print(f"== fold {f}: train {len(tr)}, held-out {len(te)}", flush=True)
        model = sg.train_segmenter([imgs[i] for i in tr], [ms[i] for i in tr], 25, f)
        model.eval()
        tri = [imgs[i] for i in tr]
        Xs = [p2.feats_for(model, tri, 6)]
        Ys = [y[tr]]
        for c in range(2):
            Xs.append(
                p2.feats_for(
                    model,
                    [
                        sg.paste_aug(
                            i.resize((256, 256)), np.ones((256, 256), bool), rng, p=1.0
                        )[0]
                        for i in tri
                    ],
                    6,
                )
            )
            Ys.append(y[tr])
        Xs.append(
            p2.feats_for(
                model,
                [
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
                    for i in tri
                ],
                6,
            )
        )
        Ys.append(y[tr])
        clf = cd.fit_lr(np.concatenate(Xs), np.concatenate(Ys))
        V = versions([imgs[i] for i in te], 100 + f, s1, s2)
        mult = {"clean": 1, "bg": 2, "bg_new": 2, "bg_new2": 2, "wb": 2, "blur": 1}
        for k in KINDS:
            pr = clf.predict_proba(p2.feats_for(model, V[k], 6)).argmax(1)
            yy = np.repeat(y[te], mult[k])
            res[k].append(float((pr == yy).mean()))
            if k == "clean":
                clean_pred[te] = pr
        print("   ", {k: round(res[k][-1], 3) for k in KINDS}, flush=True)
        del model
        torch.mps.empty_cache()
    print(
        "\nGrouped 5-fold CV of the whole pipeline (accuracy per fold; mean, min-max):"
    )
    for k in KINDS:
        print(
            f"  {k:8s} mean {np.mean(res[k]):.4f}  range {min(res[k]):.3f}-{max(res[k]):.3f}   folds {[round(v, 3) for v in res[k]]}"
        )
    report(y, clean_pred, "grouped CV clean (all folds pooled)")
    json.dump(res, open(f"{OUT_DIR}/logs4/cv_pipeline_results.json", "w"))


if __name__ == "__main__":
    main()
