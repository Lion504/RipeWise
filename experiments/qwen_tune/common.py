"""Shared helpers for the Qwen3.5-0.8B ripeness tuning experiments.

The prompt is the app's own scan prompt (backend/app/services/inference.py).
Training and validation score the ripeness value inside the app's JSON answer:
the answer is forced up to the ripeness field and the four label words are
compared at that position.
"""

import csv
import random
import re
import sys

import torch
from paths import BACKEND_DIR, BASE_MODEL, QWEN_DIR, SPLITS_CSV, banana_path
from PIL import Image

BASE = str(BASE_MODEL)
OUT = QWEN_DIR
SPLITS = str(SPLITS_CSV)
CLASSES = ["unripe", "turning", "ripe", "overripe"]

sys.path.insert(0, str(BACKEND_DIR))


def scan_prompt() -> str:
    """The app's scan prompt, copied from the source text without importing the app."""
    src = (BACKEND_DIR / "app" / "services" / "inference.py").read_text()
    m = re.search(r'SYSTEM_PROMPT = """(.*?)"""', src, re.S)
    sysp = m.group(1)
    m2 = re.search(r'SCAN_PROMPT = \(.*?\+ """(.*?)"""\s*\+ SYSTEM_PROMPT', src, re.S)
    mid = m2.group(1)
    return (
        sysp[: sysp.index("3. Tool Usage:")]
        + mid
        + sysp[sysp.index("4. Output Format:") :]
    )


USER_TEXT = "Assess this banana produce photo."
PREFIX = '{"status": "assessed", "produce": "banana", "ripeness": "'


def load_split(split):
    rows = []
    with open(SPLITS) as f:
        for r in csv.DictReader(f):
            if r["split"] == split:
                rows.append((banana_path(r["path"]), r["label"]))
    return rows


def load_model(dtype=torch.float32, device="mps"):
    from transformers import AutoModelForImageTextToText, AutoProcessor

    proc = AutoProcessor.from_pretrained(BASE)
    model = AutoModelForImageTextToText.from_pretrained(BASE, dtype=dtype).to(device)
    return model, proc


def build_inputs(proc, path, answer_prefix=PREFIX, thinking=False, image=None):
    """Chat-template prompt (thinking off) plus the forced answer prefix."""
    img = image if image is not None else Image.open(path).convert("RGB")
    msgs = [
        {"role": "system", "content": scan_prompt()},
        {
            "role": "user",
            "content": [{"type": "text", "text": USER_TEXT}, {"type": "image"}],
        },
    ]
    text = proc.apply_chat_template(
        msgs, add_generation_prompt=True, tokenize=False, enable_thinking=thinking
    )
    return proc(text=[text + answer_prefix], images=[img], return_tensors="pt")


def class_first_tokens(tok):
    ids = []
    for c in CLASSES:
        t = tok.encode(c, add_special_tokens=False)
        ids.append(t)
    return ids


def class_logprobs(model, proc, path, device="mps"):
    """Log-prob of the first token of each label word given the forced prefix.

    The four labels start with different tokens (un, turn, ripe, over), and the
    app's grammar forces the rest of the word, so the first token decides.
    """
    inp = build_inputs(proc, path)
    inp = {k: v.to(device) for k, v in inp.items()}
    first = [ids[0] for ids in class_first_tokens(proc.tokenizer)]
    with torch.no_grad():
        out = model(**inp)
        lp0 = torch.log_softmax(out.logits[0, -1].float(), -1)
    return [lp0[t].item() for t in first]


def evaluate(model, proc, rows, device="mps", log=None):
    model.eval()
    conf = [[0] * 4 for _ in range(4)]
    for i, (p, lab) in enumerate(rows):
        s = class_logprobs(model, proc, p, device)
        pred = max(range(4), key=lambda k: s[k])
        conf[CLASSES.index(lab)][pred] += 1
    correct = sum(conf[i][i] for i in range(4))
    f1 = []
    for k in range(4):
        tp = conf[k][k]
        fp = sum(conf[j][k] for j in range(4)) - tp
        fn = sum(conf[k]) - tp
        f1.append(2 * tp / (2 * tp + fp + fn) if (2 * tp + fp + fn) else 0)
    return {
        "correct": correct,
        "n": len(rows),
        "acc": correct / len(rows),
        "per_class": [conf[k][k] for k in range(4)],
        "macro_f1": sum(f1) / 4,
        "confusion": conf,
    }


def label_loss(model, proc, path, label, device="mps"):
    """Cross-entropy on the ripeness label tokens after the forced prefix.

    The label token ids are appended to the tokenised prefix, so they match the
    tokens the model produces when it writes the label after `"ripeness": "`.
    """
    ids = torch.tensor([proc.tokenizer.encode(label, add_special_tokens=False)])
    inp = build_inputs(proc, path)
    n = ids.shape[1]
    inp["input_ids"] = torch.cat([inp["input_ids"], ids], 1)
    inp["attention_mask"] = torch.ones_like(inp["input_ids"])
    inp["mm_token_type_ids"] = torch.cat(
        [inp["mm_token_type_ids"], torch.zeros_like(ids)], 1
    )
    inp = {k: v.to(device) for k, v in inp.items()}
    out = model(**inp)
    logits = out.logits[0, -n - 1 : -1].float()
    return torch.nn.functional.cross_entropy(logits, inp["input_ids"][0, -n:])


def balanced_train(per_class, seed=0):
    rows = load_split("train")
    rng = random.Random(seed)
    out = []
    for c in CLASSES:
        sub = [r for r in rows if r[1] == c]
        rng.shuffle(sub)
        out += sub[:per_class]
    rng.shuffle(out)
    return out
