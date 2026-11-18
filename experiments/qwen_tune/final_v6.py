"""Step F: end-to-end two-pass test through llama-server (run ONCE; nothing here is used to pick anything).
usage: final_v6.py OUT_DIR MAIN_ENDPOINT B1_ENDPOINT PASS1_ID APPLE_ID TOMATO_ID BANANA_LORA_ID
MAIN server = base GGUF + mmproj + all four adapters (global scale 0, selected per request). B1 server = deployed B1 GGUF.
Per image: pass 1 (pass-1 adapter) -> fruit. apple/tomato: stage adapter of the routed fruit. banana: B1 with the app's scan
prompt and answer schema (variant banana_b1) and, for comparison, the banana LoRA (banana_lora). The stage is ALSO run with the
true fruit's adapter whatever pass 1 said, so stage accuracy is separate from routing errors.
results.jsonl has one row per image; score.json is computed from it only."""

import json
import statistics
import sys
from pathlib import Path

from common import USER_TEXT as B1_USER
from common import scan_prompt
from paths import QWEN_DIR
from v6_common import (
    PASS1_FORMAT,
    PASS1_PROMPT,
    PASS1_USER,
    ask,
    b64_of,
    stage_format,
    stage_prompt,
)

out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
MAIN, B1EP = sys.argv[2], sys.argv[3]
P1, AP, TO, BL = (int(x) for x in sys.argv[4:8])
Q = str(QWEN_DIR) + "/"
M = Q + "manifests/"
APPFMT = json.load(open(Q + "manifests_v6/app_scan_format.json"))
B1SYS = scan_prompt()
SETS = [
    ("banana_clean", "p_banana_clean", "banana"),
    ("bg", "p_banana_bg", "banana"),
    ("bg_new", "p_banana_bg_new", "banana"),
    ("bg_new2", "p_banana_bg_new2", "banana"),
    ("wb", "p_banana_wb", "banana"),
    ("blur", "p_banana_blur", "banana"),
    ("frame_cut", "p_banana_frame_cut", "banana"),
    ("frame_small", "p_banana_frame_small", "banana"),
    ("apple_test", "p_apple_test", None),
    ("tomato_test", "p_tomato_test", None),
    ("negatives", "p_negatives", None),
]
sysp = {f: stage_prompt(f) for f in ("apple", "tomato", "banana")}
fmts = {f: stage_format(f) for f in sysp}
ids = {"apple": AP, "tomato": TO, "banana": BL}


def stage(fruit, b):
    raw, ms, _ = ask(
        MAIN,
        sysp[fruit],
        "What is the ripeness stage?",
        fmts[fruit],
        b,
        lora=[{"id": ids[fruit], "scale": 1.0}],
        max_tokens=40,
        temperature=0.0,
    )
    return json.loads(raw)["stage"], ms


def banana_b1(b):
    raw, ms, _ = ask(B1EP, B1SYS, B1_USER, APPFMT, b, max_tokens=2048, temperature=0.2)
    a = json.loads(raw)
    return (a.get("ripeness") if a.get("status") == "assessed" else a.get("status")), ms


done = {}
if (out / "results.jsonl").exists():
    for line in open(out / "results.jsonl"):
        d = json.loads(line)
        done[(d["set"], d["id"])] = d
f = open(out / "results.jsonl", "a")
rows = []
for name, man, default in SETS:
    for m in json.load(open(M + man + ".json")):
        mid = m.get("id") or m.get("image_id")
        if (name, mid) in done:
            rows.append(done[(name, mid)])
            continue
        exp = m.get("expected_produce") or {
            "unsupported": "none",
            "unclear": "unclear",
        }.get(m["expected_status"], default)
        b = b64_of(m["path"])
        d = {
            "set": name,
            "id": mid,
            "expected": exp,
            "stage_expected": m.get("expected_ripeness"),
        }
        try:
            raw, d["ms_pass1"], _ = ask(
                MAIN,
                PASS1_PROMPT,
                PASS1_USER,
                PASS1_FORMAT,
                b,
                lora=[{"id": P1, "scale": 1.0}],
                max_tokens=30,
                temperature=0.0,
            )
            d["pass1"] = json.loads(raw)["produce"]
        except Exception as e:
            d["pass1"] = None
            d["ms_pass1"] = 0
            d["err"] = repr(e)[:100]
        try:
            if (
                exp in ids
            ):  # stage with the true fruit's adapter (stage accuracy independent of routing)
                d["stage_true_lora"], d["ms_stage_true_lora"] = stage(exp, b)
                if exp == "banana":
                    d["stage_true_b1"], d["ms_stage_true_b1"] = banana_b1(b)
            r = d["pass1"]  # routed stage (what the phone would do)
            if r in ("apple", "tomato"):
                d["stage_routed"], d["ms_stage_routed"] = (
                    (d["stage_true_lora"], d["ms_stage_true_lora"])
                    if r == exp
                    else stage(r, b)
                )
            elif r == "banana":
                d["stage_routed"], d["ms_stage_routed"] = (
                    (d["stage_true_b1"], d["ms_stage_true_b1"])
                    if exp == "banana"
                    else banana_b1(b)
                )
                if exp == "banana":
                    d["stage_routed_lora"], d["ms_stage_routed_lora"] = (
                        d["stage_true_lora"],
                        d["ms_stage_true_lora"],
                    )
                else:
                    d["stage_routed_lora"], d["ms_stage_routed_lora"] = stage(
                        "banana", b
                    )
        except Exception as e:
            d["err2"] = repr(e)[:100]
        f.write(json.dumps(d) + "\n")
        f.flush()
        rows.append(d)
    print(name, "done", flush=True)


def pct(a, b):
    return {"correct": a, "n": b, "accuracy": a / b if b else None}


sc = {"sets": {}}
for name, _, _ in SETS:
    rs = [r for r in rows if r["set"] == name]
    fr = [r for r in rs if r["expected"] in ids]
    if not fr:  # negatives: pass 1 must say none (or unclear for the dark images)
        sc["sets"][name] = {
            "negatives": pct(sum(r["pass1"] == r["expected"] for r in rs), len(rs)),
            "false_assessed": sum(
                r["pass1"] in ("banana", "apple", "tomato") for r in rs
            ),
            "dark": pct(
                sum(
                    r["pass1"] == r["expected"]
                    for r in rs
                    if r["expected"] == "unclear"
                ),
                sum(r["expected"] == "unclear" for r in rs),
            ),
        }
        continue
    s = {
        "n": len(rs),
        "pass1_fruit": pct(sum(r["pass1"] == r["expected"] for r in fr), len(fr)),
        "stage_given_true_fruit_lora": pct(
            sum(r.get("stage_true_lora") == r["stage_expected"] for r in fr), len(fr)
        ),
        "e2e_lora": pct(
            sum(
                r["pass1"] == r["expected"]
                and r.get("stage_true_lora") == r["stage_expected"]
                for r in fr
            ),
            len(fr),
        ),
    }
    if name != "apple_test" and name != "tomato_test":
        s["stage_given_true_fruit_b1"] = pct(
            sum(r.get("stage_true_b1") == r["stage_expected"] for r in fr), len(fr)
        )
        s["e2e_b1"] = pct(
            sum(
                r["pass1"] == r["expected"]
                and r.get("stage_true_b1") == r["stage_expected"]
                for r in fr
            ),
            len(fr),
        )
    s["by_stage_e2e_lora"] = {}
    for r in fr:
        c = s["by_stage_e2e_lora"].setdefault(r["stage_expected"], [0, 0])
        c[0] += (
            r["pass1"] == r["expected"]
            and r.get("stage_true_lora") == r["stage_expected"]
        )
        c[1] += 1
    tot = [
        r["ms_pass1"] + r.get("ms_stage_routed", 0)
        for r in rs
        if r.get("stage_routed") is not None
    ]
    s["median_ms_pass1"] = statistics.median(r["ms_pass1"] for r in rs)
    s["median_ms_pass2_routed"] = (
        statistics.median(r["ms_stage_routed"] for r in rs if "ms_stage_routed" in r)
        if tot
        else None
    )
    s["median_ms_total_routed"] = statistics.median(tot) if tot else None
    sc["sets"][name] = s
json.dump(sc, open(out / "score.json", "w"), indent=1)
print(json.dumps(sc, indent=1)[:6000])
