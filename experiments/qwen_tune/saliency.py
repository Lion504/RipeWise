"""Per-tensor saliency of the ripeness loss on a balanced subset of the train split."""

import json
import os
import sys
import time

import torch
from common import OUT, balanced_train, label_loss, load_model

PER_CLASS = int(sys.argv[1]) if len(sys.argv) > 1 else 40
DT = torch.bfloat16 if os.environ.get("SAL_BF16", "1") == "1" else torch.float32
model, proc = load_model(dtype=DT)
model.eval()
rows = balanced_train(PER_CLASS)
params = {
    n: p
    for n, p in model.named_parameters()
    if p.ndim >= 2 and "embed_tokens" not in n and "lm_head" not in n
}
for n, p in model.named_parameters():
    p.requires_grad_(n in params)
fisher = {n: 0.0 for n in params}
gnorm = {n: 0.0 for n in params}
t0 = time.time()
tot = 0.0
for i, (path, lab) in enumerate(rows):
    model.zero_grad(set_to_none=True)
    loss = label_loss(model, proc, path, lab)
    loss.backward()
    tot += loss.item()
    names = list(params)
    sq = torch.stack([(params[n].grad ** 2).sum() for n in names]).cpu().tolist()
    for n, v in zip(names, sq):
        fisher[n] += v
        gnorm[n] += v**0.5
    model.zero_grad(set_to_none=True)
    torch.mps.empty_cache()
    if i % 10 == 0:
        print(
            i,
            len(rows),
            round(tot / (i + 1), 4),
            round(time.time() - t0),
            "mem_GB",
            round(torch.mps.driver_allocated_memory() / 1e9, 2),
            flush=True,
        )
res = []
for n, p in params.items():
    w = p.detach()
    res.append(
        {
            "name": n,
            "numel": p.numel(),
            "fisher_trace": fisher[n] / len(rows),
            "fisher_per_param": fisher[n] / len(rows) / p.numel(),
            "per_sample_grad_norm": gnorm[n] / len(rows),
            "weight_norm": w.float().norm().item(),
            "rel_grad": gnorm[n] / len(rows) / w.float().norm().item(),
        }
    )
json.dump(
    {"n": len(rows), "mean_loss": tot / len(rows), "tensors": res},
    open(OUT / "saliency.json", "w"),
)
print("done", time.time() - t0)
