"""Confusion and mean stage log-probs on the apple val subset for one checkpoint (CKPT_DIR FILE)."""

import collections
import sys

import data_v5 as D
import torch
from common import OUT, load_model
from produce_common import STAGES

d = OUT / "ckpt" / sys.argv[1]
f = sys.argv[2]
model, proc = load_model(dtype=torch.bfloat16)
named = dict(model.named_parameters())
ts = torch.load(d / "state.pt")["master"] if f == "final" else torch.load(d / f)
for k, v in ts.items():
    named[k].data.copy_(v)
model.eval()
tok = proc.tokenizer
conf = collections.Counter()
lps = collections.defaultdict(list)
vs = D.val_sets()["apple"]
for s in vs:
    path, kind, produce, stage, seed = s
    pcs = [
        ('{"status": "', 0),
        ("assessed", 0),
        ('", "produce": "', 0),
        (produce, 0),
        ('", "ripeness": "', 0),
    ]
    ids, _ = D.encode_pieces(proc, pcs)
    with torch.no_grad():
        inp = {
            k: v.to("mps")
            for k, v in D.build_inputs5(proc, D.load_image(s), ids).items()
        }
        lg = torch.log_softmax(model(**inp).logits[0, -1].float(), -1)
    sc = [
        lg[tok.encode(w, add_special_tokens=False)[0]].item() for w in STAGES["apple"]
    ]
    pred = STAGES["apple"][max(range(3), key=lambda i: sc[i])]
    conf[(stage, pred)] += 1
    lps[stage].append(sc)
for st in STAGES["apple"]:
    print(
        st,
        {p: conf[(st, p)] for p in STAGES["apple"]},
        "mean logp",
        [round(sum(x[i] for x in lps[st]) / len(lps[st]), 2) for i in range(3)],
    )
