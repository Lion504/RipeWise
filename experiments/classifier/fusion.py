"""Round 4: pick the distilled seed on val, pick the fusion weight on val, then test each candidate once."""

import numpy as np
from common import OUT_DIR, report
from evalsets import (
    KINDS,
    all_probs,
    cnn_prob_fn,
    fmt,
    get_sets,
    save_preds,
    score_probs,
)

M = np.load(f"{OUT_DIR}/features/r4_selected_probs.npz", allow_pickle=True)
mv, mt = M["val"].item(), M["test"].item()
print("measurement model:", str(M["name"]))
V = get_sets("val")
best = None
for tag in ("dist_l_s0", "dist_l_s1"):
    pv = all_probs(cnn_prob_fn([tag]), "val", V)
    r = score_probs(pv, "val", V)
    print("val", tag, fmt(r))
    if best is None or r["comb"] > best[0]:
        best = (r["comb"], tag, pv)
_, tag, cv = best
print("selected distilled CNN on val:", tag)
fb = None
for w in (0.25, 0.5, 0.75):
    r = score_probs({k: w * cv[k] + (1 - w) * mv[k] for k in KINDS}, "val", V)
    print(f"val fusion w_cnn={w}", fmt(r))
    if fb is None or r["comb"] > fb[0] + 1e-9:
        fb = (r["comb"], w)
w = fb[1]
print("selected fusion weight on val:", w)
T = get_sets("test")
ct = all_probs(cnn_prob_fn([tag]), "test", T)
ft_ = {k: w * ct[k] + (1 - w) * mt[k] for k in KINDS}
for name, p in ((tag, ct), ("fusion", ft_)):
    print(f"TEST {name}: {fmt(score_probs(p, 'test', T))}")
    for k in ("clean", "bg_new", "wb"):
        report(T[k][1], p[k].argmax(1), f"{name} test {k}")
    save_preds("r4_" + name, "test", p)
save_preds("r4_" + tag, "val", cv)
save_preds("r4_fusion", "val", {k: w * cv[k] + (1 - w) * mv[k] for k in KINDS})
