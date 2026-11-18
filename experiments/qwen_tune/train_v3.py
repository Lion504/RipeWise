"""Round 2: train a few tensors on status + produce + ripeness with negatives.

usage: train_v3.py NAME TENSORS LR TOTAL_SAMPLES SEGMENT_MINUTES [EVAL_EVERY_SAMPLES]; starts from ckpt/B1_status/tensors.pt
Runs for at most SEGMENT_MINUTES, saves state (masters, Adam state, position) and exits;
run it again with the same arguments to resume. Eval (val, strict-schema decisions) at step 0
and every EVAL_EVERY_SAMPLES samples; each eval saves tensors_<k>.pt.
"""

import json
import sys
import time

import data_v2
import data_v3
import torch
from common import OUT, load_model
from data_v2 import sample_loss

data_v2.load_image = data_v3.load_image

name, tensors, lr, total, seg_min = (
    sys.argv[1],
    sys.argv[2].split(","),
    float(sys.argv[3]),
    int(sys.argv[4]),
    float(sys.argv[5]),
)
eval_every = int(sys.argv[6]) if len(sys.argv) > 6 else 465
ACC = 4
out = OUT / "ckpt" / name
out.mkdir(parents=True, exist_ok=True)
torch.manual_seed(0)
model, proc = load_model(dtype=torch.bfloat16)
named = dict(model.named_parameters())
assert all(t in named for t in tensors)
for n, p in named.items():
    p.requires_grad_(n in tensors)
init = torch.load(OUT / "ckpt" / "B1_status" / "tensors.pt")
for t in tensors:
    named[t].data.copy_(init[t])
orig = {t: named[t].detach().float().cpu() for t in tensors}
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
t0 = time.time()
all_samples = data_v3.train_samples(total, 3030)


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
    r = data_v3.evaluate_v3(model, proc)
    r.update(seen=state["seen"], steps=state["seen"] // ACC)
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
run, cnt = 0.0, 0
while state["seen"] < total:
    s = all_samples[state["seen"]]
    loss = sample_loss(model, proc, s)
    (loss / ACC).backward()
    run += loss.item()
    cnt += 1
    state["seen"] += 1
    if state["seen"] % ACC == 0:
        for t in tensors:
            master[t].grad = named[t].grad.float()
            named[t].grad = None
        opt.step()
        opt.zero_grad(set_to_none=True)
        with torch.no_grad():
            for t in tensors:
                named[t].copy_(master[t])
        torch.mps.empty_cache()
        if (state["seen"] // ACC) % 20 == 0:
            print(
                f"seen {state['seen']}/{total} loss {run / cnt:.4f} t={time.time() - t0:.0f}s mem={torch.mps.driver_allocated_memory() / 1e9:.1f}GB",
                flush=True,
            )
            run, cnt = 0.0, 0
    if state["seen"] % eval_every == 0 or state["seen"] == total:
        do_eval()
        save_state()
    if time.time() - t0 > seg_min * 60 and state["seen"] % ACC == 0:
        save_state()
        print("SEGMENT END", state["seen"], flush=True)
        sys.exit(0)
save_state()
print("TRAIN DONE", flush=True)
