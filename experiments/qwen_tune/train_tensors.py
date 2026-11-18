"""Idea A: train only a few named tensors (full delta) on the ripeness loss.

usage: train_tensors.py NAME TENSOR[,TENSOR...] LR EPOCHS MAX_MINUTES [PER_CLASS]
The model runs in bf16 (memory); the trained tensors keep fp32 master copies that
AdamW updates, then are copied back into the bf16 weights. Saves the fp32 masters
of the epoch with the best val accuracy to qwen-tune/ckpt/NAME/tensors.pt.
"""

import json
import os
import random
import sys
import time

import torch
from common import OUT, balanced_train, evaluate, label_loss, load_model, load_split

name, tensors, lr, epochs, max_min = (
    sys.argv[1],
    sys.argv[2].split(","),
    float(sys.argv[3]),
    int(sys.argv[4]),
    float(sys.argv[5]),
)
per_class = int(sys.argv[6]) if len(sys.argv) > 6 else 0
ACC = int(os.environ.get("ACC", "4"))
torch.manual_seed(0)
model, proc = load_model(dtype=torch.bfloat16)
named = dict(model.named_parameters())
missing = [t for t in tensors if t not in named]
assert not missing, missing
for n, p in named.items():
    p.requires_grad_(n in tensors)
orig = {t: named[t].detach().float().cpu() for t in tensors}
master = {t: named[t].detach().float().clone().requires_grad_(True) for t in tensors}
opt = torch.optim.AdamW(list(master.values()), lr=lr, weight_decay=0.0)
rows = balanced_train(per_class) if per_class else load_split("train")
val = load_split("val")
out = OUT / "ckpt" / name
out.mkdir(parents=True, exist_ok=True)
log = []
t0 = time.time()
step = 0
stop = False
best = (-1, None)
for ep in range(epochs):
    random.Random(ep).shuffle(rows)
    model.eval()
    run = 0.0
    for i, (p, lab) in enumerate(rows):
        loss = label_loss(model, proc, p, lab)
        (loss / ACC).backward()
        run += loss.item()
        if (i + 1) % ACC == 0:
            for t in tensors:
                master[t].grad = named[t].grad.float()
                named[t].grad = None
            opt.step()
            opt.zero_grad(set_to_none=True)
            step += 1
            with torch.no_grad():
                for t in tensors:
                    named[t].copy_(master[t])
            torch.mps.empty_cache()
            if step % 10 == 0:
                print(
                    f"ep{ep} step{step} loss {run / (i + 1):.4f} t={time.time() - t0:.0f}s mem={torch.mps.driver_allocated_memory() / 1e9:.1f}GB",
                    flush=True,
                )
        if time.time() - t0 > max_min * 60:
            stop = True
            break
    r = evaluate(model, proc, val)
    r.update(
        epoch=ep, steps=step, train_loss=run / max(1, i + 1), seconds=time.time() - t0
    )
    print("VAL", json.dumps(r), flush=True)
    log.append(r)
    if r["correct"] > best[0]:
        best = (r["correct"], ep)
        torch.save({t: master[t].detach().cpu() for t in tensors}, out / "tensors.pt")
    if stop:
        break
saved = torch.load(out / "tensors.pt")
delta = {
    t: {
        "numel": orig[t].numel(),
        "rel_change_fro": ((saved[t] - orig[t]).norm() / orig[t].norm()).item(),
    }
    for t in tensors
}
json.dump(
    {"tensors": tensors, "lr": lr, "log": log, "best_epoch": best[1], "delta": delta},
    open(out / "result.json", "w"),
    indent=1,
)
print("DELTA", json.dumps(delta))
