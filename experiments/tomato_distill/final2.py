"""Final tomato candidates. Weights are fixed on VAL only (declared here before test is scored):
  (a) student alone; (b) student + colour LR: weight on the student from 0.1..0.9; (c) student + round-3 3-seed average + colour LR: weights on a 0.1 grid summing to 1.
  Choice rule: highest val accuracy, ties to the weights closest to equal. Test is scored once for each of a, b, c (references: two-teacher average, round-3 ensemble alone).
usage: python final2.py STUDENT_TAG"""

import itertools
import os
import sys
import time

import distill as d
import numpy as np
import onnxruntime as ort
import pandas as pd
import torch
import torchvision.transforms as T

tag = sys.argv[1]
ck = torch.load(f"{d.OUT}/{tag}.pt", map_location="cpu")
size = ck["args"]["size"]
m = d.make_model(ck["args"]["model"], size)
m.load_state_dict(ck["state"])
m = m.to(d.dev)
va, vy, vdf = d.load("val")
te, ty, tdf = d.load("test")
cols = ["p_green", "p_half-ripe", "p_fully-ripe"]


def other(path_fmt, df, s):
    return (
        pd.read_csv(path_fmt.format(s=s))
        .set_index("crop_path")
        .loc[df.crop_path, cols]
        .to_numpy()
    )


S = {"val": d.probs(m, va, size), "test": d.probs(m, te, size)}
L = {
    s: other(f"{d.ROOT}/measure/preds_meas_logreg_{{s}}.csv", df, s)
    for s, df in (("val", vdf), ("test", tdf))
}
R = {
    s: other(f"{d.ROOT}/preds/tomato_r3_ens3_{{s}}.csv", df, s)
    for s, df in (("val", vdf), ("test", tdf))
}


def acc(p, y):
    return float((p.argmax(1) == y).mean())


# (b)
gb = {
    round(w, 1): acc(w * S["val"] + (1 - w) * L["val"], vy)
    for w in np.arange(0.1, 1.0, 0.1)
}
wb = max(gb, key=lambda k: (gb[k], -abs(k - 0.5)))
print(
    "(b) val acc by student weight",
    {k: round(v, 4) for k, v in gb.items()},
    "chosen",
    wb,
)
# (c)
gc = {}
for ws, wr in itertools.product(range(1, 9), range(1, 9)):
    wl = 10 - ws - wr
    if wl >= 1:
        gc[(ws / 10, wr / 10, wl / 10)] = acc(
            ws / 10 * S["val"] + wr / 10 * R["val"] + wl / 10 * L["val"], vy
        )
wc = max(gc, key=lambda k: (gc[k], -sum(abs(x - 1 / 3) for x in k)))
print(
    "(c) best val acc",
    round(gc[wc], 4),
    "weights (student, r3 ens3, colour LR) =",
    wc,
    "| equal weights val acc:",
    round(acc((S["val"] + R["val"] + L["val"]) / 3, vy), 4),
)
cand = {
    "a_student": lambda s: S[s],
    "b_student_lr": lambda s: wb * S[s] + (1 - wb) * L[s],
    "c_student_r3_lr": lambda s: wc[0] * S[s] + wc[1] * R[s] + wc[2] * L[s],
}


def rep(name, y, p):
    r = d.metrics(y, p)
    print(
        f"[{name}] acc {int(round(r['acc'] * len(y)))}/{len(y)} = {r['acc']:.4f} F1 {r['f1']:.4f} per-class {r['per_class']}/{r['total']}\n  confusion {r['cm']}"
    )


def write(name, df, y, p, split):
    o = pd.DataFrame(
        {
            "crop_path": df.crop_path,
            "label": [d.CL[i] for i in y],
            "pred": [d.CL[i] for i in p.argmax(1)],
        }
    )
    for i, c in enumerate(d.CL):
        o["p_" + c] = p[:, i].round(4)
    o.to_csv(f"{d.OUT}/preds_{name}_{split}.csv", index=False)


for name, f in cand.items():
    rep(f"{name} val", vy, f("val"))
    rep(f"{name} TEST", ty, f("test"))
    write(name, vdf, vy, f("val"), "val")
    write(name, tdf, ty, f("test"), "test")
# references (not candidates)
tp = []
for t in ("teach_dino", "teach_convnext"):
    c = torch.load(f"{d.OUT}/{t}.pt", map_location="cpu")
    tm = d.make_model(c["args"]["model"], c["args"]["size"])
    tm.load_state_dict(c["state"])
    tp.append(d.probs(tm.to(d.dev), te, c["args"]["size"]))
    del tm
rep("reference: two-teacher average TEST", ty, np.mean(tp, 0))
rep("reference: round-3 3-seed ensemble TEST", ty, R["test"])
write("ref_teacher_avg", tdf, ty, np.mean(tp, 0), "test")
# phone cost of the student
m = m.cpu().eval()
path = f"{d.OUT}/{tag}.onnx"
torch.onnx.export(
    m,
    torch.zeros(1, 3, size, size),
    path,
    input_names=["x"],
    output_names=["logits"],
    dynamic_axes={"x": {0: "b"}, "logits": {0: "b"}},
    opset_version=17,
    dynamo=False,
)
so = ort.SessionOptions()
so.intra_op_num_threads = so.inter_op_num_threads = 1
s = ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])
tf = T.Compose([T.Resize((size, size)), T.ToTensor(), T.Normalize(d.MEAN, d.STD)])
xs = torch.stack([tf(i) for i in te]).numpy()
lg = np.concatenate(
    [s.run(None, {"x": xs[i : i + 64]})[0] for i in range(0, len(xs), 64)]
)
print(
    "student ONNX predictions identical to torch on test:",
    bool((lg.argmax(1) == S["test"].argmax(1)).all()),
    "| size MB",
    round(os.path.getsize(path) / 1e6, 1),
    "| params M",
    round(sum(p.numel() for p in m.parameters()) / 1e6, 2),
)
for _ in range(5):
    s.run(None, {"x": xs[:1]})
t0 = time.perf_counter()
[s.run(None, {"x": xs[:1]}) for _ in range(50)]
print(
    "student onnxruntime 1-thread latency ms",
    round((time.perf_counter() - t0) / 50 * 1000, 1),
)
