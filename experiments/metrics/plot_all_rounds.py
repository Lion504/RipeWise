"""One figure comparing every model round: accuracy, macro F1, macro recall, MAE and MSE on train / val / test, per fruit.

Reads metrics_all.csv. One representative model per round (the chosen one; for rounds that adopted nothing,
the run named in REPS). Clean versions only. Tomato is shown as 2 stages (not yet / ready) for every round,
so the final 2-stage model is compared on equal terms (3-stage classifier rounds are collapsed).
Test uses phone-form answers when they exist, otherwise the faster teacher-forced check (hollow markers).
"""

import csv
import os
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.lines import Line2D
from matplotlib.patches import Patch

REPO_ROOT = Path(__file__).resolve().parents[2]
TRAINING_DIR = Path(
    os.environ.get("RIPEWISE_TRAINING_DIR") or REPO_ROOT / "models" / "training"
)

M = TRAINING_DIR / "metrics"
OUT = M / "figures"
OUT.mkdir(exist_ok=True)

# (round label, method_id, family, adopted)
REPS = [
    ("Base", "R16_Qwen_base_tf", "qwen", False),
    ("R9", "R09_mnv3s_e15", "cnn", True),
    ("R10", "R10_l_bg_s0", "cnn", True),
    ("R11", "R11_Qwen_A1_tf", "qwen", True),
    ("R12", "R12_l_bg_ens3", "cnn", True),
    ("R13", "R13_meas_sog6_lr", "meas", True),
    ("R16", "R16_Qwen_B1_status_tf", "qwen", True),
    ("R17", "R17_apple_large_224_s0", "cnn", True),
    ("R17", "R17_tomato_large_288_s0", "cnn", True),
    ("R18", "R18_tomato_fusion_tomato_logreg", "meas", True),
    ("R19", "R19_Qwen_B2_aug_tf", "qwen", False),
    ("R20", "R20_tomato_r3_ens3", "cnn", True),
    ("R21", "R21_tomato_a_student", "cnn", True),
    ("R22", "R22_apple_r4_ens3", "cnn", True),
    ("R23", "R23_Qwen_B3_vis_tf", "qwen", False),
    ("R25", "R25_Qwen_P2_soup2_tf", "qwen", False),
    ("R26", "R26_Qwen_P4_final_tf", "qwen", False),
    ("R28", "R28_Qwen_P5_final_tf", "qwen", False),
    ("R29", "R29_{fruit}", "lora", True),
]
FAMILY = {
    "cnn": ("Small image classifier (CNN)", "#e8eef7"),
    "meas": ("Colour measurement (+ classifier)", "#eef6ea"),
    "qwen": ("Qwen 0.8B, retrained tensors", "#fbefe3"),
    "lora": ("Qwen 0.8B, two-pass add-ons (final)", "#f6e3f0"),
}
FRUITS = [
    ("banana", "Banana (4 stages)"),
    ("apple", "Apple (3 stages)"),
    ("tomato", "Tomato (2 stages)"),
]
METRICS = [
    ("accuracy", "Accuracy"),
    ("macro_f1", "Macro F1"),
    ("macro_recall", "Macro recall"),
    ("mae", "MAE (stages off)"),
    ("mse", "MSE (stages off, squared)"),
]
SPLITS = [
    ("train", "Train", "#8c8c8c", "--"),
    ("val", "Validation", "#1f6fb4", "-"),
    ("test", "Test", "#d9480f", "-"),
]

rows = list(csv.DictReader(open(M / "metrics_all.csv")))


def stage_ok(r, fruit):
    s = r["stages"]
    if fruit == "tomato":
        return s in ("tomato2-collapsed", "tomato2", "2-stage")
    return True


def pick(method_id, fruit, split):
    if method_id.startswith("R29_"):
        method_id = None
        cand = [
            r
            for r in rows
            if r["round"] == "29" and r["fruit"] == fruit and r["split"] == split
        ]
    else:
        cand = [
            r
            for r in rows
            if r["method_id"] == method_id
            and r["fruit"] == fruit
            and r["split"] == split
        ]
    cand = [
        r
        for r in cand
        if r["decision_method"] != "MISSING"
        and r["version"] in ("clean", "")
        and stage_ok(r, fruit)
    ]
    if not cand:
        return None, None
    tf = True
    if split == "test":
        phone = [r for r in cand if r["decision_method"].startswith("phone-form")]
        if phone:
            cand, tf = phone, False
        elif all(r["decision_method"].startswith("teacher-forced") for r in cand):
            tf = True
        else:
            tf = False
    else:
        tf = False
    yes = [r for r in cand if r["chosen"] == "yes"]
    cand = yes or cand
    on = [
        r for r in cand if "thinking on" in r["decision_method"]
    ]  # base model was deployed with thinking on
    if method_id == "R16_Qwen_base_tf" and on:
        cand = on
    return cand[0], tf


fig, axes = plt.subplots(len(METRICS), len(FRUITS), figsize=(18, 17), sharex="col")
table = []
for c, (fruit, ftitle) in enumerate(FRUITS):
    pts = []
    for label, mid, fam, adopted in REPS:
        got = {s: pick(mid, fruit, s) for s, *_ in SPLITS}
        if all(v[0] is None for v in got.values()):
            continue
        pts.append((label, fam, adopted, got))
    xs = list(range(len(pts)))
    for rr, (mkey, mtitle) in enumerate(METRICS):
        ax = axes[rr][c]
        for x, (label, fam, adopted, got) in zip(xs, pts):
            ax.axvspan(x - 0.5, x + 0.5, color=FAMILY[fam][1], zorder=0, lw=0)
        for skey, sname, color, ls in SPLITS:
            X, Y = [], []
            for x, (label, fam, adopted, got) in zip(xs, pts):
                r, tf = got[skey]
                if r is None or r[mkey] == "":
                    continue
                y = float(r[mkey])
                X.append(x)
                Y.append(y)
                hollow = (not adopted) or tf
                ax.plot(
                    x,
                    y,
                    marker="*" if label == "R29" else "o",
                    ms=15 if label == "R29" else 6.5,
                    color=color,
                    mfc="white" if hollow else color,
                    mew=1.6,
                    zorder=4,
                )
                if rr == 0 and c == 0 and False:
                    pass
            ax.plot(X, Y, color=color, ls=ls, lw=1.4, alpha=0.85, zorder=3)
        if mkey == "accuracy":
            ax.axhline(0.9, color="black", lw=0.9, ls=":", zorder=2)
            ax.text(-0.42, 0.9, "90% target", ha="left", va="bottom", fontsize=8)
        if mkey in ("accuracy", "macro_f1", "macro_recall"):
            ax.set_ylim(0.35, 1.02)
        else:
            ax.set_ylim(0, 0.95 if mkey == "mae" else 1.6)
        ax.set_xlim(-0.5, len(pts) - 0.5)
        ax.set_xticks(xs)
        ax.set_xticklabels([p[0] for p in pts], fontsize=9)
        ax.grid(axis="y", alpha=0.3)
        if c == 0:
            ax.set_ylabel(mtitle, fontsize=11)
        if rr == 0:
            ax.set_title(ftitle, fontsize=13, fontweight="bold")
        # annotate final test value
        r, _ = pts[-1][3]["test"]
        if r is not None and r[mkey] != "":
            v = float(r[mkey])
            ax.annotate(
                f"{v:.3f}",
                (xs[-1], v),
                xytext=(-8, 22 if mkey in ("mae", "mse") else 10),
                textcoords="offset points",
                ha="right",
                fontsize=9,
                color="#d9480f",
                fontweight="bold",
            )
    for label, fam, adopted, got in pts:
        row = [fruit, label]
        for s, *_ in SPLITS:
            r, tf = got[s]
            row += [
                "" if r is None else f"{float(r['accuracy']):.3f}",
                "" if r is None else r["n"],
            ]
        table.append(row)

handles = [
    Line2D([0], [0], color=col, ls=ls, marker="o", label=name)
    for _, name, col, ls in SPLITS
]
handles += [
    Line2D(
        [0],
        [0],
        color="#555",
        marker="o",
        mfc="white",
        ls="",
        label="Not adopted, or test by fast check only",
    ),
    Line2D(
        [0],
        [0],
        color="#d9480f",
        marker="*",
        ms=13,
        ls="",
        label="Final model (round 29)",
    ),
]
handles += [Patch(facecolor=col, label=name) for name, col in FAMILY.values()]
fig.legend(
    handles=handles,
    loc="lower center",
    ncol=5,
    fontsize=9.5,
    frameon=False,
    bbox_to_anchor=(0.5, -0.005),
)
fig.suptitle(
    "RipeWise ripeness models: every training round on train, validation and test",
    fontsize=15,
    fontweight="bold",
    y=0.998,
)
fig.text(
    0.5,
    0.975,
    "One model per round (the one chosen; for rounds that adopted nothing, the best or last run). Clean photos only. "
    "Tomato is scored as 2 stages (not yet / ready) for every round. Train = 300 training photos (round 29: 200), "
    "so it is optimistic.\nTest uses real phone-format answers where available; hollow markers on Qwen rounds 25-26 "
    "use the fast check. Round 29 test is end to end: the model names the fruit itself, and a wrong fruit counts as wrong. "
    "Base = Qwen3.5-0.8B before any training.",
    ha="center",
    va="top",
    fontsize=9,
    color="#333",
)
fig.tight_layout(rect=(0, 0.04, 1, 0.955))
for ext in ("png", "pdf"):
    fig.savefig(OUT / f"all_rounds_comparison.{ext}", dpi=200, bbox_inches="tight")
with open(OUT / "all_rounds_comparison_points.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(
        [
            "fruit",
            "round",
            "train_acc",
            "train_n",
            "val_acc",
            "val_n",
            "test_acc",
            "test_n",
        ]
    )
    w.writerows(table)
print("saved", OUT / "all_rounds_comparison.png", file=sys.stderr)
for t in table:
    print(t)
