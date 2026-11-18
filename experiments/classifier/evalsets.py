"""Score a probability function on clean + every hard set of a split (clean, bg, bg_new, wb, blur).
Also provides the CNN loader and a 3-seed probability average."""

import numpy as np
import pandas as pd
import torch
import train as tr
from common import CLASSES, OUT_DIR, load_images, load_split, report
from hardset import load_hard, load_hard_ids

KINDS = ["clean", "bg", "bg_new", "wb", "blur"]


def get_sets(split):
    p, y, _ = load_split(split)
    d = {"clean": (load_images(p), y)}
    d.update(load_hard(split))
    return d


def save_preds(name, split, probs):
    """Write preds/{name}_{split}_{kind}.csv with image_id,label,pred and the four class probabilities."""
    import os

    _, y0, df = load_split(split)
    ids = {"clean": df.image_id.tolist(), **load_hard_ids(split)}
    sets = get_sets(split)
    os.makedirs(f"{OUT_DIR}/preds", exist_ok=True)
    for k in KINDS:
        pr = np.asarray(probs[k])
        out = pd.DataFrame(
            {
                "image_id": ids[k],
                "label": [CLASSES[i] for i in sets[k][1]],
                "pred": [CLASSES[i] for i in pr.argmax(1)],
            }
        )
        for i, c in enumerate(CLASSES):
            out["p_" + c] = pr[:, i]
        out.to_csv(f"{OUT_DIR}/preds/{name}_{split}_{k}.csv", index=False)


def score_probs(probs, split, sets=None):
    sets = sets or get_sets(split)
    r = {}
    for k in KINDS:
        r[k] = (
            int((np.asarray(probs[k]).argmax(1) == sets[k][1]).sum()),
            len(sets[k][1]),
        )
    r["comb"] = float(np.mean([r[k][0] / r[k][1] for k in KINDS]))
    return r


def all_probs(prob_fn, split, sets=None):
    sets = sets or get_sets(split)
    return {k: prob_fn(sets[k][0]) for k in KINDS}


def score(prob_fn, split, sets=None, verbose=False, name=""):
    """prob_fn(list of PIL images) -> (n,4) probabilities. Returns {kind: (correct, n)} plus comb (mean of 5 accuracies)."""
    sets = sets or get_sets(split)
    r = {}
    preds = {}
    for k in KINDS:
        im, y = sets[k]
        pr = prob_fn(im).argmax(1)
        preds[k] = pr
        r[k] = (int((pr == y).sum()), len(y))
        if verbose:
            report(y, pr, f"{name} {split} {k}")
    r["comb"] = float(np.mean([r[k][0] / r[k][1] for k in KINDS]))
    return r, preds


def fmt(r):
    return (
        " ".join(f"{k} {r[k][0]}/{r[k][1]}" for k in KINDS) + f" comb {r['comb']:.3f}"
    )


def cnn_prob_fn(tags):
    """Average softmax probabilities of one or more saved CNN checkpoints."""
    models = []
    for t in tags:
        ck = torch.load(f"{OUT_DIR}/ckpt/{t}.pt", map_location="cpu")
        a = ck["args"]
        m = tr.make_model(a["model"], pretrained=False)
        m.load_state_dict(ck["state"])
        models.append((m.to(tr.dev), a["size"]))

    def fn(imgs):
        return sum(
            torch.softmax(tr.predict(m, imgs, s), 1) for m, s in models
        ).numpy() / len(models)

    return fn


if __name__ == "__main__":
    import sys

    split = sys.argv[1]
    for name, tags in [
        ("mnv3s_noaug_s0", ["mnv3s_e15"]),
        ("l_bg_s0 (r2 pick)", ["l_bg_s0"]),
        ("l_bg 3-seed avg", ["l_bg_s0", "l_bg_s1", "l_bg_s2"]),
    ]:
        r, _ = score(cnn_prob_fn(tags), split)
        print(f"{split} {name}: {fmt(r)}", flush=True)
