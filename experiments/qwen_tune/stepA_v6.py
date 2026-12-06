"""Step A: adapter switching. Same images asked with no lora field / scale 0 / scale 1 / scale 0 again; compare answers and time.
usage: stepA_v6.py ENDPOINT OUT.json   (server started with --lora dummy --lora-init-without-apply)"""

import json
import random
import statistics
import sys

from paths import QWEN_DIR
from v6_common import PASS1_FORMAT, PASS1_PROMPT, PASS1_USER, ask, b64_of

ep, out = sys.argv[1], sys.argv[2]
M = str(QWEN_DIR / "manifests") + "/"
rows = []
for n in ("p_apple_test", "p_tomato_test", "p_banana_clean"):
    m = json.load(open(M + n + ".json"))
    random.Random(3).shuffle(m)
    rows += m[:8]
# strict pass-1 schema, temperature 0 (a free-text first try was noisy and is not used)
# also records the log-prob of the answer token so small perturbations show
modes = {
    "none": None,
    "s0": [{"id": 0, "scale": 0.0}],
    "s1": [{"id": 0, "scale": 1.0}],
    "s0b": [{"id": 0, "scale": 0.0}],
    "none2": None,
}
res = []
times = {k: [] for k in modes}
for m in rows:
    b = b64_of(m["path"])
    rec = {"id": m["id"]}
    for k, adapter in modes.items():
        txt, ms, _ = ask(
            ep,
            PASS1_PROMPT,
            PASS1_USER,
            PASS1_FORMAT,
            b,
            lora=adapter,
            max_tokens=60,
            temperature=0.0,
        )
        rec[k] = txt
        times[k].append(ms)
    res.append(rec)
summary = {
    "n": len(res),
    "none==s0": sum(r["none"] == r["s0"] for r in res),
    "s0==s0b": sum(r["s0"] == r["s0b"] for r in res),
    "none==none2": sum(r["none"] == r["none2"] for r in res),
    "none==s1": sum(r["none"] == r["s1"] for r in res),
    "median_ms": {k: statistics.median(v) for k, v in times.items()},
}
json.dump({"summary": summary, "rows": res}, open(out, "w"), indent=1)
print(json.dumps(summary))
