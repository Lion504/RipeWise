"""Compute round 29 (two-pass, one add-on per fruit) metrics in the metrics_all.csv format and append them.

Train: teacher-forced argmax on the trainer's fixed 200-crop train subset at the chosen epoch.
Val: phone-form answers (llama-server, Q4_K_M + GGUF add-on) on the full val split, chosen epoch.
Test: phone-form end to end (pass 1 names the fruit, pass 2 the stage); a wrong fruit counts as wrong.
"""

import csv
import json
import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
TRAINING_DIR = Path(
    os.environ.get("RIPEWISE_TRAINING_DIR") or REPO_ROOT / "models" / "training"
)

Q = TRAINING_DIR / "qwen-tune"
M = TRAINING_DIR / "metrics"
STAGES = {
    "banana": ["unripe", "turning", "ripe", "overripe"],
    "apple": ["immature", "semi-mature", "mature"],
    "tomato": ["not_yet", "ready"],
}
CHOSEN = {"banana": 6, "apple": 6, "tomato": 5}
TOMATO = {"green": "not_yet", "half-ripe": "not_yet", "fully-ripe": "ready"}


def metrics(pairs, fruit):
    st = STAGES[fruit]
    n = len(pairs)
    correct = sum(t == p for t, p in pairs)
    f1s = []
    recs = []
    for s in st:
        tp = sum(t == s and p == s for t, p in pairs)
        fp = sum(t != s and p == s for t, p in pairs)
        fn = sum(t == s and p != s for t, p in pairs)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        recs.append(rec)
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
    ordinal = [(st.index(t), st.index(p)) for t, p in pairs if p in st]
    errs = [abs(a - b) for a, b in ordinal]
    return dict(
        n=n,
        correct=correct,
        accuracy=correct / n,
        macro_f1=sum(f1s) / len(f1s),
        macro_recall=sum(recs) / len(recs),
        mae=sum(errs) / len(errs) if errs else "",
        mse=sum(e * e for e in errs) / len(errs) if errs else "",
        not_assessed=n - len(ordinal),
        not_assessed_rate=(n - len(ordinal)) / n,
        n_ordinal=len(ordinal),
    )


def norm(fruit, label):
    return TOMATO.get(label, label) if fruit == "tomato" else label


rows = []
for fruit, ep in CHOSEN.items():
    base = dict(
        round="29",
        method_name=f"Qwen two-pass, {fruit} add-on (rank 16)",
        method_id=f"R29_{fruit}_ep{ep}",
        checkpoint=f"qwen-tune/lora_v6/{fruit}/ep{ep}",
        chosen="yes",
        fruit=fruit,
        version="",
        stages=f"{len(STAGES[fruit])}-stage",
        origin="round29_metrics.py",
        wrong_produce="",
    )
    tr = [
        json.loads(line)
        for line in open(Q / f"lora_v6/{fruit}/train_subset_preds.jsonl")
    ]
    tr = [(norm(fruit, r["label"]), r["pred"]) for r in tr if r["epoch"] == ep]
    m = metrics(tr, fruit)
    rows.append(
        {
            **base,
            "split": "train",
            **m,
            "decision_method": "teacher-forced argmax on the trainer's 200-crop train subset (HF bf16, RTX 4090)",
            "source": f"qwen-tune/lora_v6/{fruit}/train_subset_preds.jsonl (epoch {ep})",
            "pred_file": f"qwen-tune/lora_v6/{fruit}/train_subset_preds.jsonl",
        }
    )
    va = [
        json.loads(line) for line in open(Q / f"runs_v6/C/{fruit}/ep{ep}/results.jsonl")
    ]
    va = [(norm(fruit, r["label"]), r["pred"]) for r in va]
    rows.append(
        {
            **base,
            "split": "val",
            **metrics(va, fruit),
            "decision_method": "phone-form: Q4_K_M GGUF + GGUF add-on via llama-server, stage-only schema, temperature 0",
            "source": f"qwen-tune/runs_v6/C/{fruit}/ep{ep}/results.jsonl",
            "pred_file": f"qwen-tune/runs_v6/C/{fruit}/ep{ep}/results.jsonl",
        }
    )

final = [json.loads(line) for line in open(Q / "runs_v6/F/final/results.jsonl")]
TEST_SETS = {"banana": "banana_clean", "apple": "apple_test", "tomato": "tomato_test"}
for fruit, s in TEST_SETS.items():
    ep = CHOSEN[fruit]
    pairs = []
    for r in final:
        if r["set"] != s or r.get("stage_expected") is None:
            continue
        # banana rows hold both the B1 route (stage_routed) and the add-on route (stage_routed_lora);
        # apple and tomato only have the add-on route, stored as stage_routed
        routed = (
            r.get("stage_routed_lora", r.get("stage_routed"))
            if fruit == "banana"
            else r.get("stage_routed")
        )
        pred = routed if r["pass1"] == fruit and routed is not None else "wrong_fruit"
        pairs.append((r["stage_expected"], pred))
    rows.append(
        {
            "round": "29",
            "method_name": f"Qwen two-pass, {fruit} add-on (rank 16)",
            "method_id": f"R29_{fruit}_ep{ep}",
            "checkpoint": f"qwen-tune/lora_v6/{fruit}/ep{ep}",
            "chosen": "yes",
            "fruit": fruit,
            "split": "test",
            **metrics(pairs, fruit),
            "version": "",
            "stages": f"{len(STAGES[fruit])}-stage",
            "origin": "round29_metrics.py",
            "wrong_produce": "",
            "decision_method": "phone-form end to end: pass-1 add-on names the fruit, then the fruit add-on gives the stage; wrong fruit = wrong",
            "source": "qwen-tune/runs_v6/F/final/results.jsonl",
            "pred_file": "qwen-tune/runs_v6/F/final/results.jsonl",
        }
    )

rows = [r for r in rows if r]
with open(M / "metrics_all.csv") as f:
    cols = csv.DictReader(f).fieldnames
    old = [r for r in csv.DictReader(open(M / "metrics_all.csv")) if r["round"] != "29"]
with open(M / "metrics_all.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
    w.writeheader()
    w.writerows(old)
    w.writerows(rows)
for r in rows:
    print(
        r["fruit"],
        r["split"],
        r["n"],
        round(r["accuracy"], 4),
        round(r["macro_f1"], 4),
        r["mae"] if r["mae"] == "" else round(r["mae"], 4),
    )
