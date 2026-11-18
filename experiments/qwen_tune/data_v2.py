"""Round 2 data: bananas (assessed), apple crops (unsupported), dark/blurred bananas (unclear)."""

import csv
import random

import torch
from common import CLASSES, PREFIX, build_inputs, class_first_tokens, load_split
from paths import CROPS
from PIL import Image, ImageFilter

PRODUCE = CROPS


def produce_crops(split):
    """Non-banana crops of the other produce job's split (apple only so far; tomato when it exists)."""
    out = []
    for d in sorted(PRODUCE.iterdir()):
        f = d / f"{split}.csv"
        if not f.exists():
            continue
        for r in csv.DictReader(open(f)):
            if r["truncated"] == "0" and min(int(r["width"]), int(r["height"])) >= 64:
                out.append(str(d / r["crop_path"]))
    return out


def darken(img, seed):
    """Near-black, heavily blurred copy: brightness x0.005 after a strong blur."""
    from PIL import ImageEnhance

    img = img.filter(ImageFilter.GaussianBlur(radius=10 + (seed % 5)))
    return ImageEnhance.Brightness(img).enhance(0.005)


# sample = (path, kind, label, seed)   kind in banana | produce | dark
def train_epoch(ep, seed0=0):
    rng = random.Random(1000 + ep)
    bananas = load_split("train")
    nb = len(bananas)
    n_prod = round(nb * 20 / 70)
    n_dark = round(nb * 10 / 70)
    prods = produce_crops("train")
    rng.shuffle(prods)
    prods = (prods * 2)[:n_prod] if len(prods) < n_prod else prods[:n_prod]
    darks = rng.sample(bananas, n_dark)
    s = [(p, "banana", lbl, 0) for p, lbl in bananas]
    s += [(p, "produce", "", 0) for p in prods]
    s += [(p, "dark", lbl, rng.randrange(1000)) for p, lbl in darks]
    rng.shuffle(s)
    return s


def val_sets():
    rng = random.Random(7)
    bananas = load_split("val")
    prods = produce_crops("val")
    rng.shuffle(prods)
    darks = rng.sample(bananas, 20)
    return (
        [(p, "banana", lbl, 0) for p, lbl in bananas],
        [(p, "produce", "", 0) for p in prods[:30]],
        [(p, "dark", lbl, i) for i, (p, lbl) in enumerate(darks)],
    )


def load_image(path, kind, seed):
    img = Image.open(path).convert("RGB")
    return darken(img, seed) if kind == "dark" else img


# Answer pieces: (text, trained?)
def pieces(kind, label):
    if kind == "banana":
        return [
            ('{"status": "', 0),
            ("assessed", 1),
            ('", "produce": "', 0),
            ("banana", 1),
            ('", "ripeness": "', 0),
            (label, 1),
        ]
    if kind == "produce":
        return [
            ('{"status": "', 0),
            ("unsupported", 1),
            ('", "produce": ', 0),
            ("null", 1),
            (', "ripeness": ', 0),
            ("null", 1),
        ]
    return [
        ('{"status": "', 0),
        ("unclear", 1),
        ('", "produce": ', 0),
        ("null", 1),
        (', "ripeness": ', 0),
        ("null", 1),
    ]


def sample_loss(model, proc, s, device="mps"):
    path, kind, label, seed = s
    tok = proc.tokenizer
    inp = build_inputs(proc, None, answer_prefix="", image=load_image(path, kind, seed))
    ids, mask = [], []
    for text, tr in pieces(kind, label):
        t = tok.encode(text, add_special_tokens=False)
        ids += t
        mask += [tr] * len(t)
    ids_t = torch.tensor([ids])
    n = len(ids)
    inp["input_ids"] = torch.cat([inp["input_ids"], ids_t], 1)
    inp["attention_mask"] = torch.ones_like(inp["input_ids"])
    inp["mm_token_type_ids"] = torch.cat(
        [inp["mm_token_type_ids"], torch.zeros_like(ids_t)], 1
    )
    inp = {k: v.to(device) for k, v in inp.items()}
    logits = model(**inp).logits[0, -n - 1 : -1].float()
    ce = torch.nn.functional.cross_entropy(
        logits, inp["input_ids"][0, -n:], reduction="none"
    )
    m = torch.tensor(mask, device=device, dtype=torch.bool)
    return ce[m].mean()


STATUSES = ["assessed", "unclear", "unsupported"]


def decide(model, proc, s, device="mps"):
    """Grammar-constrained greedy decoding of the strict schema: status, then ripeness for assessed."""
    path, kind, label, seed = s
    tok = proc.tokenizer
    img = load_image(path, kind, seed)
    st_first = [tok.encode(x, add_special_tokens=False)[0] for x in STATUSES]
    assert len(set(st_first)) == 3
    with torch.no_grad():
        inp = {
            k: v.to(device)
            for k, v in build_inputs(
                proc, None, answer_prefix='{"status": "', image=img
            ).items()
        }
        lp = torch.log_softmax(model(**inp).logits[0, -1].float(), -1)
        status = STATUSES[max(range(3), key=lambda k: lp[st_first[k]].item())]
        if status != "assessed":
            return status, None
        inp = {
            k: v.to(device)
            for k, v in build_inputs(
                proc, None, answer_prefix=PREFIX, image=img
            ).items()
        }
        lp = torch.log_softmax(model(**inp).logits[0, -1].float(), -1)
        first = [ids[0] for ids in class_first_tokens(tok)]
        return status, CLASSES[max(range(4), key=lambda k: lp[first[k]].item())]


def evaluate_v2(model, proc, device="mps"):
    model.eval()
    ban, prod, dark = val_sets()
    conf = [[0] * 4 for _ in range(4)]
    abst = 0
    for s in ban:
        st, pred = decide(model, proc, s, device)
        if pred is None:
            abst += 1
        else:
            conf[CLASSES.index(s[2])][CLASSES.index(pred)] += 1
    correct = sum(conf[i][i] for i in range(4))
    pc = [conf[i][i] for i in range(4)]
    prod_rej = sum(decide(model, proc, s, device)[0] == "unsupported" for s in prod)
    dark_not_assessed = sum(
        decide(model, proc, s, device)[0] != "assessed" for s in dark
    )
    return {
        "banana_correct": correct,
        "banana_n": len(ban),
        "banana_abstain": abst,
        "per_class": pc,
        "produce_unsupported": prod_rej,
        "produce_n": len(prod),
        "dark_not_assessed": dark_not_assessed,
        "dark_n": len(dark),
        "confusion": conf,
    }
