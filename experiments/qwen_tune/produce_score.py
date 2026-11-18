"""Phone-form scorer for the multi-produce experiment (the app runner only knows bananas).

usage: produce_score.py MANIFEST.json OUT_DIR [ENDPOINT]
Manifest rows: {id, path, expected_status, expected_produce?, expected_ripeness?}.
Sends one request per image (system prompt, strict experiment schema, thinking off, temperature 0.2,
seed 42, max 2048 tokens); an invalid answer is retried once like the app does. Writes
OUT_DIR/results.jsonl and OUT_DIR/score.json.
"""

import base64
import io
import json
import statistics
import sys
import time
from pathlib import Path

import httpx
from PIL import Image
from produce_common import (
    PROMPT,
    STAGES,
    USER_TEXT,
    answer_valid,
    prep_image,
    schema_format,
)

manifest = json.load(open(sys.argv[1]))
out = Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
endpoint = sys.argv[3] if len(sys.argv) > 3 else "http://127.0.0.1:18090/v1"
fmt = schema_format()


def ask(b64):
    body = {
        "model": "qwen3.5-0.8b",
        "temperature": 0.2,
        "seed": 42,
        "max_tokens": 2048,
        "response_format": fmt,
        "chat_template_kwargs": {"enable_thinking": False},
        "messages": [
            {"role": "system", "content": PROMPT},
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": USER_TEXT},
                    {
                        "type": "image_url",
                        "image_url": {"url": "data:image/jpeg;base64," + b64},
                    },
                ],
            },
        ],
    }
    r = httpx.post(endpoint + "/chat/completions", json=body, timeout=75)
    r.raise_for_status()
    return r.json()


def parse(resp):
    text = resp["choices"][0]["message"]["content"]
    a = json.loads(text)
    if (
        not answer_valid(a)
        or not str(a.get("selection_note", "")).strip()
        or any(
            not str(x).strip()
            for x in a.get("observations", []) + a.get("limitations", [])
        )
    ):
        raise ValueError("invalid")
    return a


rows = []
done = {}
if (out / "results.jsonl").exists():
    for line in open(out / "results.jsonl"):
        d = json.loads(line)
        done[d["id"]] = d
f = open(out / "results.jsonl", "a")
for i, m in enumerate(manifest):
    if m["id"] in done:
        rows.append(done[m["id"]])
        continue
    buf = io.BytesIO()
    prep_image(Image.open(m["path"]).convert("RGB")).save(buf, "JPEG", quality=95)
    b64 = base64.b64encode(buf.getvalue()).decode()
    t0 = time.perf_counter()
    ans = None
    tries = 0
    err = None
    for tries in (1, 2):
        try:
            resp = ask(b64)
            ans = parse(resp)
            break
        except Exception as e:  # invalid answer or transport error
            err = repr(e)[:200]
    ms = int((time.perf_counter() - t0) * 1000)
    d = {
        **m,
        "answer": ans,
        "tries": tries,
        "error": None if ans else err,
        "ms": ms,
        "tokens": resp["usage"]["completion_tokens"] if ans else None,
    }
    f.write(json.dumps(d) + "\n")
    f.flush()
    rows.append(d)
    print(
        f"{i + 1}/{len(manifest)} {m['id']}: {ans['status'] if ans else 'INVALID'} {ans.get('produce') if ans else ''} {ans.get('ripeness') if ans else ''}",
        flush=True,
    )

# scoring
res = {
    "n": len(rows),
    "valid": sum(1 for r in rows if r["answer"]),
    "by_produce": {},
    "negatives": {},
}
res["valid_rate"] = res["valid"] / len(rows)
times = sorted(r["ms"] for r in rows)
res["timing_ms"] = {
    "median": statistics.median(times),
    "p95": times[max(0, int(0.95 * len(times)) - 1)],
}
for p in STAGES:
    sub = [
        r
        for r in rows
        if r.get("expected_status") == "assessed" and r.get("expected_produce") == p
    ]
    if not sub:
        continue
    cl = STAGES[p]
    conf = {c: {k: 0 for k in cl + ["other_produce", "not_assessed"]} for c in cl}
    for r in sub:
        a = r["answer"]
        if not a or a["status"] != "assessed":
            k = "not_assessed"
        elif a["produce"] != p:
            k = "other_produce"
        else:
            k = a["ripeness"]
        conf[r["expected_ripeness"]][k] += 1
    correct = sum(conf[c][c] for c in cl)
    f1 = []
    for c in cl:
        tp = conf[c][c]
        fp = sum(conf[o][c] for o in cl) - tp
        fn = sum(conf[c].values()) - tp
        f1.append(2 * tp / (2 * tp + fp + fn) if (2 * tp + fp + fn) else 0)
    res["by_produce"][p] = {
        "n": len(sub),
        "correct": correct,
        "accuracy": correct / len(sub),
        "macro_f1": sum(f1) / len(cl),
        "per_class": {c: [conf[c][c], sum(conf[c].values())] for c in cl},
        "confusion": conf,
        "not_assessed": sum(conf[c]["not_assessed"] for c in cl),
        "wrong_produce": sum(conf[c]["other_produce"] for c in cl),
    }
for status in ("unsupported", "unclear"):
    sub = [r for r in rows if r.get("expected_status") == status]
    if sub:
        res["negatives"][status] = {
            "n": len(sub),
            "correct": sum(
                1 for r in sub if r["answer"] and r["answer"]["status"] == status
            ),
            "false_assessed": sum(
                1 for r in sub if r["answer"] and r["answer"]["status"] == "assessed"
            ),
        }
json.dump(res, open(out / "score.json", "w"), indent=1)
print(json.dumps({k: v for k, v in res.items() if k != "by_produce"}))
for p, v in res["by_produce"].items():
    print(
        p,
        v["correct"],
        "/",
        v["n"],
        round(v["accuracy"], 3),
        v["per_class"],
        "not_assessed",
        v["not_assessed"],
        "wrong_produce",
        v["wrong_produce"],
    )
