"""Round 5: banana + apple + tomato training from B1 weights (same 4 tensors unless more are named).

usage: train_v5.py NAME TENSORS LR EPOCHS SEGMENT_MINUTES EVAL_EVERY
Resumable (state.pt); eval at EVAL_EVERY samples, each eval saves tensors_<seen>.pt.
"""

import json
import os
import sys
import time

import data_v5 as D
import torch
from common import OUT, load_model

name, tensors, lr, epochs, seg_min, eval_every = (
    sys.argv[1],
    sys.argv[2].split(","),
    float(sys.argv[3]),
    int(sys.argv[4]),
    float(sys.argv[5]),
    int(sys.argv[6]),
)
EPOCH_N = 999
ACC = int(os.environ.get("ACC", "4"))
out = OUT / "ckpt" / name
out.mkdir(parents=True, exist_ok=True)
torch.manual_seed(0)
model, proc = load_model(dtype=torch.bfloat16)
named = dict(model.named_parameters())
init = torch.load(OUT / "ckpt" / "B1_status" / "tensors.pt")
for n, p in named.items():
    p.requires_grad_(n in tensors)
for t in tensors:
    if t in init:
        named[t].data.copy_(init[t])
master = {t: named[t].detach().float().clone().requires_grad_(True) for t in tensors}
opt = torch.optim.AdamW(list(master.values()), lr=lr, weight_decay=0.0)
state = {"seen": 0, "log": []}
if (out / "state.pt").exists():
    st = torch.load(out / "state.pt")
    for t in tensors:
        master[t].data.copy_(st["master"][t])
        named[t].data.copy_(st["master"][t])
    opt.load_state_dict(st["opt"])
    state = st["meta"]
    print("resumed at", state["seen"], flush=True)
WARM = int(os.environ.get("WARM", "0"))  # apple-only warm-up samples before the mix
LR_WARM = float(os.environ.get("LR_WARM", "1e-5"))
ACC_WARM = int(os.environ.get("ACC_WARM", "4"))
total = WARM + EPOCH_N * epochs
warm_list = D.apple_only(WARM, 4242) if WARM else []
VBT = os.environ.get("VARIANT") == "bt"
vs = D.val_sets_bt() if VBT else D.val_sets()
t0 = time.time()


def save_state():
    torch.save(
        {
            "master": {t: master[t].detach().cpu() for t in tensors},
            "opt": opt.state_dict(),
            "meta": state,
        },
        out / "state.pt",
    )


def do_eval():
    r = D.evaluate(model, proc, vs)
    r.update(seen=state["seen"])
    print("VAL", json.dumps(r), flush=True)
    state["log"].append(r)
    torch.save(
        {t: master[t].detach().cpu() for t in tensors},
        out / f"tensors_{state['seen']}.pt",
    )
    json.dump(state["log"], open(out / "val_log.json", "w"), indent=1)


if state["seen"] == 0:
    do_eval()
model.eval()
cache = {}
run, cnt = 0.0, 0
while state["seen"] < total:
    in_warm = state["seen"] < WARM
    acc = ACC_WARM if in_warm else ACC
    for g in opt.param_groups:
        g["lr"] = LR_WARM if in_warm else lr
    if in_warm:
        s = warm_list[state["seen"]]
    else:
        ep, pos = divmod(state["seen"] - WARM, EPOCH_N)
        if ep not in cache:
            cache = {ep: (D.train_epoch_bt if VBT else D.train_epoch)(ep, 1000)}
        s = cache[ep][pos]
    loss = D.sample_loss(model, proc, s)
    (loss / acc).backward()
    run += loss.item()
    cnt += 1
    state["seen"] += 1
    if (state["seen"] - (0 if in_warm else WARM)) % acc == 0:
        for t in tensors:
            master[t].grad = named[t].grad.float()
            named[t].grad = None
        opt.step()
        opt.zero_grad(set_to_none=True)
        with torch.no_grad():
            for t in tensors:
                named[t].copy_(master[t])
        torch.mps.empty_cache()
        if (state["seen"] // acc) % 20 == 0:
            print(
                f"seen {state['seen']}/{total} loss {run / cnt:.4f} t={time.time() - t0:.0f}s mem={torch.mps.driver_allocated_memory() / 1e9:.1f}GB",
                flush=True,
            )
            run, cnt = 0.0, 0
    if (
        (WARM and state["seen"] == WARM)
        or (state["seen"] - WARM) % eval_every == 0
        or state["seen"] == total
    ):
        do_eval()
        save_state()
    if (
        time.time() - t0 > seg_min * 60
        and (state["seen"] - (0 if in_warm else WARM)) % acc == 0
    ):
        save_state()
        print("SEGMENT END", state["seen"], flush=True)
        sys.exit(0)
save_state()
print("TRAIN DONE", flush=True)
