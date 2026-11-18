"""Score the val-chosen student on test ONCE, and its fusion with the colour-measurement model (weight fixed on val). usage: python final.py STUDENT_TAG"""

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
a = ck["args"]
size = a["size"]
m = d.make_model(a["model"], size)
m.load_state_dict(ck["state"])
m = m.to(d.dev)
va, vy, vdf = d.load("val")
te, ty, tdf = d.load("test")
pv, pt = d.probs(m, va, size), d.probs(m, te, size)
meas = {
    s: pd.read_csv(f"{d.ROOT}/measure/preds_meas_logreg_{s}.csv").set_index("crop_path")
    for s in ("val", "test")
}
mv = (
    meas["val"]
    .loc[vdf.crop_path, ["p_green", "p_half-ripe", "p_fully-ripe"]]
    .to_numpy()
)
mt = (
    meas["test"]
    .loc[tdf.crop_path, ["p_green", "p_half-ripe", "p_fully-ripe"]]
    .to_numpy()
)
accs = {
    round(w, 1): float(((w * pv + (1 - w) * mv).argmax(1) == vy).mean())
    for w in np.arange(0.1, 1.0, 0.1)
}
w = max(accs, key=lambda k: (accs[k], -abs(k - 0.5)))
print(
    "fusion val acc by weight on student:",
    {k: round(v, 4) for k, v in accs.items()},
    "chosen",
    w,
)
fv, ft = w * pv + (1 - w) * mv, w * pt + (1 - w) * mt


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


for name, (a_v, a_t) in {"student": (pv, pt), "student_fusion": (fv, ft)}.items():
    rep(f"{name} val", vy, a_v)
    rep(f"{name} TEST", ty, a_t)
    write(name, vdf, vy, a_v, "val")
    write(name, tdf, ty, a_t, "test")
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
    "ONNX test predictions identical to torch:",
    bool((lg.argmax(1) == pt.argmax(1)).all()),
    "; size MB",
    round(os.path.getsize(path) / 1e6, 1),
    "; params M",
    round(sum(p.numel() for p in m.parameters()) / 1e6, 2),
)
for _ in range(5):
    s.run(None, {"x": xs[:1]})
t = time.perf_counter()
[s.run(None, {"x": xs[:1]}) for _ in range(50)]
print(
    "onnxruntime 1-thread latency ms", round((time.perf_counter() - t) / 50 * 1000, 1)
)
