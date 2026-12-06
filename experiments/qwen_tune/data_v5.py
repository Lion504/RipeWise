"""Multi-produce training and validation data (banana, apple, tomato) with negatives."""

import csv
import os
import random

import numpy as np
import torch
from common import USER_TEXT, load_split
from paths import CROPS
from PIL import Image, ImageEnhance, ImageFilter
from produce_common import PRODUCES, PROMPT, STAGES, TOMATO_MAP, prep_image

# optional apple stage weights, e.g. APPLE_W="semi-mature=2" (default equal thirds)
APPLE_WEIGHTS = {
    k: float(v)
    for k, v in (x.split("=") for x in os.environ.get("APPLE_W", "").split(",") if x)
}


def read_rows(produce, split, drop_truncated=True, min_side=48):
    out = []
    for r in csv.DictReader(open(CROPS / produce / f"{split}.csv")):
        if drop_truncated and (
            r["truncated"] == "1" or min(int(r["width"]), int(r["height"])) < min_side
        ):
            continue
        lab = TOMATO_MAP[r["class"]] if produce == "tomato" else r["class"]
        out.append((str(CROPS / produce / r["crop_path"]), lab, r["class"]))
    return out


def bgpool(produce, lo, hi):
    return [str(CROPS / f"{produce}_bgpool" / f"bg_{i:04d}.jpg") for i in range(lo, hi)]


def proc_bg(seed, size=224):
    rng = random.Random(seed)
    col = np.array([rng.randrange(30, 250) for _ in range(3)], np.float32)
    a = np.ones((size, size, 3), np.float32) * col
    r = rng.random()
    if r < 0.4:
        a *= (1 + 0.2 * np.sin(np.arange(size) / rng.randrange(6, 40) * 6.28))[
            None, :, None
        ]
    elif r < 0.8:
        a += np.random.default_rng(seed).normal(0, 20, a.shape)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def darken(img, seed):
    img = img.filter(ImageFilter.GaussianBlur(radius=10 + (seed % 5)))
    return ImageEnhance.Brightness(img).enhance(0.005)


# sample = (path, kind, produce, stage, seed); kind: fruit | bg | proc | dark
def load_image(s):
    path, kind, produce, stage, seed = s
    if kind == "proc":
        return proc_bg(seed, 256)
    img = prep_image(Image.open(path).convert("RGB"))
    return darken(img, seed) if kind == "dark" else img


def pieces(s):
    path, kind, produce, stage, seed = s
    if kind == "fruit":
        return [
            ('{"status": "', 0),
            ("assessed", 1),
            ('", "produce": "', 0),
            (produce, 1),
            ('", "ripeness": "', 0),
            (stage, 1),
        ]
    status = (
        "unclear" if kind == "dark" else "unsupported"
    )  # kinds bg, proc, neg_apple, dark
    return [
        ('{"status": "', 0),
        (status, 1),
        ('", "produce": ', 0),
        ("null", 1),
        (', "ripeness": ', 0),
        ("null", 1),
    ]


def banana_rows(split):
    return [(p, "fruit", "banana", lbl, 0) for p, lbl in load_split(split)]


def fruit_rows(produce, split, **kw):
    return [
        (p, "fruit", produce, lab, 0) for p, lab, _ in read_rows(produce, split, **kw)
    ]


def train_epoch(ep, n=1000):
    rng = random.Random(500 + ep)
    nb, na, nt, nn = int(n * 0.35), int(n * 0.25), int(n * 0.25), int(n * 0.15)
    ban = banana_rows("train")
    rng.shuffle(ban)
    out = [ban[(i + ep * nb) % len(ban)] for i in range(nb)]
    # apple: equal thirds
    ap = fruit_rows("apple", "train")
    by = {}
    for s in ap:
        by.setdefault(s[3], []).append(s)
    w = {"immature": 1, "semi-mature": 1, "mature": 1}
    w.update(APPLE_WEIGHTS)
    tot = sum(w.values())
    for c, v in by.items():
        out += rng.sample(v, round(na * w[c] / tot))
    # tomato: 30% ready, rest not_yet
    to = fruit_rows("tomato", "train")
    ready = [s for s in to if s[3] == "ready"]
    notyet = [s for s in to if s[3] != "ready"]
    out += rng.sample(ready, int(nt * 0.3)) + rng.sample(notyet, nt - int(nt * 0.3))
    # negatives: 60 bg patches (train range 0-119), 40 procedural, 50 dark fruit
    pool = bgpool("apple", 0, 120) + bgpool("tomato", 0, 120)
    out += [(p, "bg", "", "", 0) for p in rng.sample(pool, 60)]
    out += [("", "proc", "", "", rng.randrange(10**6)) for _ in range(40)]
    fruit = [s for s in out if s[1] == "fruit"]
    out += [
        (s[0], "dark", s[2], s[3], rng.randrange(1000))
        for s in rng.sample(fruit, nn - 100)
    ]
    rng.shuffle(out)
    return out


def val_sets():
    rng = random.Random(9)
    ban = banana_rows("val")
    ap = fruit_rows("apple", "val", drop_truncated=False)
    by = {}
    for s in ap:
        by.setdefault(s[3], []).append(s)
    apv = [x for v in by.values() for x in rng.sample(v, 30)]
    to = fruit_rows("tomato", "val", drop_truncated=False)
    ready = [s for s in to if s[3] == "ready"]
    notyet = [s for s in to if s[3] != "ready"]
    tov = rng.sample(ready, 40) + rng.sample(notyet, 60)
    neg = [
        (p, "bg", "", "", 0)
        for p in bgpool("apple", 120, 140) + bgpool("tomato", 120, 140)
    ]
    neg += [("", "proc", "", "", 777000 + i) for i in range(10)]
    fr = rng.sample(ban, 6) + rng.sample(apv, 6) + rng.sample(tov, 6)
    dark = [(s[0], "dark", s[2], s[3], i) for i, s in enumerate(fr)]
    return {"banana": ban, "apple": apv, "tomato": tov, "neg": neg, "dark": dark}


def build_inputs5(proc, image, answer_ids=None):
    msgs = [
        {"role": "system", "content": PROMPT},
        {
            "role": "user",
            "content": [{"type": "text", "text": USER_TEXT}, {"type": "image"}],
        },
    ]
    text = proc.apply_chat_template(
        msgs, add_generation_prompt=True, tokenize=False, enable_thinking=False
    )
    inp = proc(text=[text], images=[image], return_tensors="pt")
    if answer_ids:
        ids_t = torch.tensor([answer_ids])
        inp["input_ids"] = torch.cat([inp["input_ids"], ids_t], 1)
        inp["attention_mask"] = torch.ones_like(inp["input_ids"])
        inp["mm_token_type_ids"] = torch.cat(
            [inp["mm_token_type_ids"], torch.zeros_like(ids_t)], 1
        )
    return inp


def encode_pieces(proc, pcs):
    tok = proc.tokenizer
    ids, mask = [], []
    for text, tr in pcs:
        t = tok.encode(text, add_special_tokens=False)
        ids += t
        mask += [tr] * len(t)
    return ids, mask


def sample_loss(model, proc, s, device="mps"):
    ids, mask = encode_pieces(proc, pieces(s))
    inp = {k: v.to(device) for k, v in build_inputs5(proc, load_image(s), ids).items()}
    n = len(ids)
    logits = model(**inp).logits[0, -n - 1 : -1].float()
    ce = torch.nn.functional.cross_entropy(
        logits, inp["input_ids"][0, -n:], reduction="none"
    )
    return ce[torch.tensor(mask, device=device, dtype=torch.bool)].mean()


def decide(model, proc, s, device="mps"):
    """One forward on the true-answer prefix; the status, produce and ripeness choices are read off at their
    positions (grammar-constrained greedy: ripeness only among the stages of the produce)."""
    tok = proc.tokenizer
    path, kind, produce, stage, seed = s

    def first(w):
        return tok.encode(w, add_special_tokens=False)[0]

    if kind == "fruit":
        pcs = [
            ('{"status": "', 0),
            ("assessed", 0),
            ('", "produce": "', 0),
            (produce, 0),
            ('", "ripeness": "', 0),
        ]
    else:
        pcs = [('{"status": "', 0)]
    lens = [len(tok.encode(t, add_special_tokens=False)) for t, _ in pcs]
    ids, _ = encode_pieces(proc, pcs)
    with torch.no_grad():
        inp = {
            k: v.to(device) for k, v in build_inputs5(proc, load_image(s), ids).items()
        }
        lg = model(**inp).logits[0].float()
    base = inp["input_ids"].shape[1] - len(ids)

    def pos(k):  # index of the last token of piece k
        return base + sum(lens[: k + 1]) - 1

    def pick(p, words):
        return words[
            max(range(len(words)), key=lambda i: lg[p, first(words[i])].item())
        ]

    status = pick(pos(0), ["assessed", "unclear", "unsupported"])
    if kind != "fruit" or status != "assessed":
        return status, None, None
    prod = pick(pos(2), PRODUCES)
    return status, prod, pick(pos(4), STAGES[produce])


def evaluate(model, proc, vs=None):
    model.eval()
    vs = vs or val_sets()
    res = {}
    for name in PRODUCES:
        ok = bad_status = bad_prod = 0
        per = {}
        for s in vs[name]:
            st, pr, rp = decide(model, proc, s)
            good = st == "assessed" and pr == name and rp == s[3]
            ok += good
            bad_status += st != "assessed"
            bad_prod += st == "assessed" and pr != name
            c = per.setdefault(s[3], [0, 0])
            c[0] += good
            c[1] += 1
        res[name] = {
            "correct": ok,
            "n": len(vs[name]),
            "not_assessed": bad_status,
            "wrong_produce": bad_prod,
            "per_stage": per,
        }
    for name in [k for k in ("neg", "dark", "apple_neg") if k in vs]:
        res[name] = {
            "not_assessed": sum(
                decide(model, proc, s)[0] != "assessed" for s in vs[name]
            ),
            "n": len(vs[name]),
        }
    return res


def apple_only(n, seed):
    """Apple-only warm-up samples (stage weights from APPLE_W, default equal)."""
    rng = random.Random(seed)
    by = {}
    for s in fruit_rows("apple", "train"):
        by.setdefault(s[3], []).append(s)
    w = {"immature": 1, "semi-mature": 1, "mature": 1}
    w.update(APPLE_WEIGHTS)
    tot = sum(w.values())
    out = []
    for c, v in by.items():
        out += rng.sample(v, round(n * w[c] / tot))
    rng.shuffle(out)
    return out[:n] if len(out) >= n else out + rng.sample(out, n - len(out))


# ---- banana + tomato variant (VARIANT=bt) ----
def train_epoch_bt(ep, n=1000):
    rng = random.Random(900 + ep)
    nb, nt = int(n * 0.45), int(n * 0.35)
    ban = banana_rows("train")
    rng.shuffle(ban)
    out = [ban[(i + ep * nb) % len(ban)] for i in range(nb)]
    to = fruit_rows("tomato", "train")
    ready = [s for s in to if s[3] == "ready"]
    notyet = [s for s in to if s[3] != "ready"]
    out += rng.sample(ready, int(nt * 0.3)) + rng.sample(notyet, nt - int(nt * 0.3))
    apples = [r[0] for r in read_rows("apple", "train")]
    out += [(p, "neg_apple", "", "", 0) for p in rng.sample(apples, 90)]
    pool = bgpool("apple", 0, 120) + bgpool("tomato", 0, 120)
    out += [(p, "bg", "", "", 0) for p in rng.sample(pool, 40)]
    out += [("", "proc", "", "", rng.randrange(10**6)) for _ in range(30)]
    fruit = [s for s in out if s[1] == "fruit"]
    out += [
        (s[0], "dark", s[2], s[3], rng.randrange(1000)) for s in rng.sample(fruit, 40)
    ]
    rng.shuffle(out)
    return out


def val_sets_bt():
    vs = val_sets()
    rng = random.Random(11)
    by = {}
    for p, lab, _ in read_rows("apple", "val", drop_truncated=False):
        by.setdefault(lab, []).append(p)
    apv = [x for v in by.values() for x in rng.sample(v, 30)]
    fr = rng.sample(vs["banana"], 9) + rng.sample(vs["tomato"], 9)
    return {
        "banana": vs["banana"],
        "tomato": vs["tomato"],
        "neg": vs["neg"],
        "dark": [(s[0], "dark", s[2], s[3], i) for i, s in enumerate(fr)],
        "apple_neg": [(p, "neg_apple", "", "", 0) for p in apv],
    }
