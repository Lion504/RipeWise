"""Evaluate weight averages of saved checkpoints on the multi-produce val sets.

usage: eval_ckpt.py CKPT_DIR NAME=file1+file2+... [NAME=...]   (file 'final' = state.pt masters)
Each average is also saved as CKPT_DIR/avg_NAME.pt.
"""

import json
import sys

import data_v5 as D
import torch
from common import OUT, load_model

d = OUT / "ckpt" / sys.argv[1]
model, proc = load_model(dtype=torch.bfloat16)
named = dict(model.named_parameters())
vs = D.val_sets()


def get(f):
    if f == "final":
        return torch.load(d / "state.pt")["master"]
    return torch.load(d / f"tensors_{f}.pt")


for spec in sys.argv[2:]:
    name, files = spec.split("=")
    ts = [get(f) for f in files.split("+")]
    avg = {k: sum(t[k] for t in ts) / len(ts) for k in ts[0]}
    torch.save(avg, d / f"avg_{name}.pt")
    for k, v in avg.items():
        named[k].data.copy_(v)
    r = D.evaluate(model, proc, vs)
    r["name"] = name
    print("EVAL", json.dumps(r), flush=True)
