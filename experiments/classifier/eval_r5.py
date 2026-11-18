"""Round 5 checks on the fixed candidate: bg_new2 and the framing sets, for the candidate, the fusion and the round 2 seed-0 classifier.
Nothing is tuned here."""

import candidate as cd
import evalsets as es
import numpy as np
import pandas as pd
from common import CLASSES, OUT_DIR, report
from hardset import HARD, load_hard, load_hard_ids
from PIL import Image

split_list = ("val", "test")
seg = cd.load_seg()
clf = cd.candidate_from_cache()
cnn_s0 = es.cnn_prob_fn(["l_bg_s0"])
cnn_d = es.cnn_prob_fn(["dist_l_s0"])


def load_framing(split):
    m = pd.read_csv(f"{HARD}/manifest_framing_{split}.csv")
    return {
        k: (g, [Image.open(f"{HARD}/{f}").convert("RGB") for f in g.file])
        for k, g in m.groupby("kind")
    }


def save(name, split, kind, ids, labels, probs):
    out = pd.DataFrame(
        {
            "image_id": ids,
            "label": labels,
            "pred": [CLASSES[i] for i in probs.argmax(1)],
        }
    )
    for i, c in enumerate(CLASSES):
        out["p_" + c] = probs[:, i]
    out.to_csv(f"{OUT_DIR}/preds/{name}_{split}_{kind}.csv", index=False)


for split in split_list:
    print(f"===== {split}")
    models = {}
    # bg_new2
    im, y = load_hard(split)["bg_new2"]
    ids = load_hard_ids(split)["bg_new2"]
    lab = [CLASSES[i] for i in y]
    meas = cd.measurements(seg, im)
    pc = clf.predict_proba(meas)
    pd_ = cnn_d(im)
    P = {
        "candidate(measurements)": pc,
        "fusion(w=0.5)": 0.5 * pd_ + 0.5 * pc,
        "r2 seed0 classifier": cnn_s0(im),
    }
    for n, p in P.items():
        print(f"bg_new2 {n}: {int((p.argmax(1) == y).sum())}/{len(y)}")
        save("r5_" + n.split("(")[0].replace(" ", "_"), split, "bg_new2", ids, lab, p)
    if split == "test":
        for n in ("candidate(measurements)", "fusion(w=0.5)"):
            report(y, P[n].argmax(1), f"bg_new2 {n}")
    # framing
    fr = load_framing(split)
    for kind in ("small", "cut", "two"):
        g, im = fr[kind]
        y = g.label.map(CLASSES.index).to_numpy()
        meas = cd.measurements(seg, im)
        pc = clf.predict_proba(meas)
        pd_ = cnn_d(im)
        P = {
            "candidate(measurements)": pc,
            "fusion(w=0.5)": 0.5 * pd_ + 0.5 * pc,
            "r2 seed0 classifier": cnn_s0(im),
        }
        area = meas[:, 10]
        print(
            f"-- framing {kind}: mean outline area {area.mean():.3f}, outline fell back to whole photo in {(area >= 0.999).sum()}/{len(area)}"
        )
        for n, p in P.items():
            pr = p.argmax(1)
            line = f"framing {kind} {n}: label-match {int((pr == y).sum())}/{len(y)}"
            if kind == "two":
                yr = g.label_right.map(CLASSES.index).to_numpy()
                line += f"; right-photo-match {int((pr == yr).sum())}; either {int(((pr == y) | (pr == yr)).sum())}; ordinal midpoint-ish (between) {int(((pr >= np.minimum(y, yr)) & (pr <= np.maximum(y, yr))).sum())}"
            print(line)
            save(
                "r5_" + n.split("(")[0].replace(" ", "_"),
                split,
                "frame_" + kind,
                g.image_id.tolist(),
                g.label.tolist(),
                p,
            )
        if split == "test" and kind in ("small", "cut"):
            report(
                y, P["candidate(measurements)"].argmax(1), f"framing {kind} candidate"
            )
