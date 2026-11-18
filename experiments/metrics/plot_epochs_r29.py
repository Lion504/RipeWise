"""Round 29 per-epoch comparison: accuracy, macro F1, macro recall, MAE and MSE on train / val / test.

Train: teacher-forced argmax on the trainer's fixed 200-crop train subset (lora_v6/<fruit>/train_subset_preds.jsonl).
Val:   phone-form stage answers on the full val split (runs_v6/C/<fruit>/ep<N>/results.jsonl).
Test:  phone-form stage answers on the full test split, fruit given (runs_v6/E/<fruit>/ep<N>/results.jsonl).
       These per-epoch test runs were made after the epoch had been chosen on val; they were not used to choose.
Also writes epochs_r29.csv with every plotted number.
"""

import csv
import json
import os
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D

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
TOMATO = {"green": "not_yet", "half-ripe": "not_yet", "fully-ripe": "ready"}
CHOSEN = {"banana": 6, "apple": 6, "tomato": 5}
TITLES = {
    "banana": "Banana (4 stages)",
    "apple": "Apple (3 stages)",
    "tomato": "Tomato (2 stages)",
}
METRICS = [
    ("accuracy", "Accuracy"),
    ("macro_f1", "Macro F1"),
    ("macro_recall", "Macro recall"),
    ("mae", "MAE (stages off)"),
    ("mse", "MSE (stages off, squared)"),
]
SPLITS = [
    ("train", "Train (200 photos)", "#8c8c8c", "--"),
    ("val", "Validation", "#1f6fb4", "-"),
    ("test", "Test", "#d9480f", "-"),
]


def metrics(pairs, fruit):
    st = STAGES[fruit]
    n = len(pairs)
    f1s, recs = [], []
    for s in st:
        tp = sum(t == s and p == s for t, p in pairs)
        fp = sum(t != s and p == s for t, p in pairs)
        fn = sum(t == s and p != s for t, p in pairs)
        prec = tp / (tp + fp) if tp + fp else 0.0
        rec = tp / (tp + fn) if tp + fn else 0.0
        recs.append(rec)
        f1s.append(2 * prec * rec / (prec + rec) if prec + rec else 0.0)
    errs = [abs(st.index(t) - st.index(p)) for t, p in pairs if p in st]
    return dict(
        n=n,
        accuracy=sum(t == p for t, p in pairs) / n,
        macro_f1=sum(f1s) / len(f1s),
        macro_recall=sum(recs) / len(recs),
        mae=sum(errs) / len(errs),
        mse=sum(e * e for e in errs) / len(errs),
        not_assessed=n - len(errs),
    )


def norm(fruit, label):
    return TOMATO.get(label, label) if fruit == "tomato" else label


data, out_rows = {}, []
for fruit in STAGES:
    train = [
        json.loads(line)
        for line in open(Q / f"lora_v6/{fruit}/train_subset_preds.jsonl")
    ]
    for ep in range(1, 9):
        got = {
            "train": [
                (norm(fruit, r["label"]), r["pred"]) for r in train if r["epoch"] == ep
            ]
        }
        for split, d in (("val", "C"), ("test", "E")):
            f = Q / f"runs_v6/{d}/{fruit}/ep{ep}/results.jsonl"
            if f.exists():
                got[split] = [
                    (norm(fruit, r["label"]), r["pred"])
                    for r in map(json.loads, open(f))
                ]
        for split, pairs in got.items():
            m = metrics(pairs, fruit)
            data[(fruit, ep, split)] = m
            out_rows.append(
                dict(
                    fruit=fruit,
                    epoch=ep,
                    split=split,
                    chosen="yes" if ep == CHOSEN[fruit] else "no",
                    **m,
                )
            )

with open(M / "epochs_r29.csv", "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(out_rows[0].keys()))
    w.writeheader()
    w.writerows(out_rows)

fig, axes = plt.subplots(len(METRICS), 3, figsize=(16, 16), sharex=True)
for c, fruit in enumerate(STAGES):
    for r, (mk, mt) in enumerate(METRICS):
        ax = axes[r][c]
        ax.axvspan(
            CHOSEN[fruit] - 0.5, CHOSEN[fruit] + 0.5, color="#f6e3f0", zorder=0, lw=0
        )
        for sk, sn, col, ls in SPLITS:
            X = [ep for ep in range(1, 9) if (fruit, ep, sk) in data]
            Y = [data[(fruit, ep, sk)][mk] for ep in X]
            ax.plot(X, Y, color=col, ls=ls, marker="o", ms=5.5, lw=1.5, zorder=3)
            if CHOSEN[fruit] in X:
                v = data[(fruit, CHOSEN[fruit], sk)][mk]
                ax.plot(CHOSEN[fruit], v, marker="*", ms=15, color=col, zorder=4)
                if sk == "test":
                    ax.annotate(
                        f"{v:.3f}",
                        (CHOSEN[fruit], v),
                        xytext=(
                            8,
                            -14
                            if mk in ("accuracy", "macro_f1", "macro_recall")
                            else 12,
                        ),
                        textcoords="offset points",
                        fontsize=9,
                        color=col,
                        fontweight="bold",
                    )
        if mk in ("accuracy", "macro_f1", "macro_recall"):
            ax.set_ylim(0.7, 1.01)
            if mk == "accuracy":
                ax.axhline(0.9, color="black", lw=0.9, ls=":")
                ax.text(0.6, 0.9, "90% target", fontsize=8, va="bottom")
        else:
            ax.set_ylim(0, 0.35)
        ax.set_xticks(range(1, 9))
        ax.grid(axis="y", alpha=0.3)
        if c == 0:
            ax.set_ylabel(mt, fontsize=11)
        if r == 0:
            ax.set_title(
                f"{TITLES[fruit]}: chosen epoch {CHOSEN[fruit]}",
                fontsize=13,
                fontweight="bold",
            )
        if r == len(METRICS) - 1:
            ax.set_xlabel("Epoch")
handles = [
    Line2D([0], [0], color=col, ls=ls, marker="o", label=name)
    for _, name, col, ls in SPLITS
]
handles.append(
    Line2D(
        [0],
        [0],
        color="#555",
        marker="*",
        ms=13,
        ls="",
        label="Chosen epoch (picked on validation only)",
    )
)
fig.legend(
    handles=handles,
    loc="lower center",
    ncol=4,
    fontsize=10,
    frameon=False,
    bbox_to_anchor=(0.5, 0.0),
)
fig.suptitle(
    "Final model (round 29): each training epoch of the three stage add-ons",
    fontsize=15,
    fontweight="bold",
    y=0.998,
)
fig.text(
    0.5,
    0.975,
    "Stage accuracy with the fruit given (the fruit-naming pass is separate). Validation and test are real phone-format answers on the full sets "
    "(banana 58 / 80, apple 304 / 304, tomato 416 / 418).\nTrain is a fixed 200-photo sample of the training photos. "
    "The epoch was chosen on validation; the per-epoch test line was measured afterwards and was not used for the choice.",
    ha="center",
    va="top",
    fontsize=9,
    color="#333",
)
fig.tight_layout(rect=(0, 0.03, 1, 0.955))
(M / "figures").mkdir(exist_ok=True)
for ext in ("png", "pdf"):
    fig.savefig(M / "figures" / f"round29_epochs.{ext}", dpi=200, bbox_inches="tight")
for r in out_rows:
    if r["chosen"] == "yes":
        print(
            r["fruit"],
            r["epoch"],
            r["split"],
            r["n"],
            round(r["accuracy"], 4),
            round(r["macro_f1"], 4),
            round(r["mae"], 4),
        )
