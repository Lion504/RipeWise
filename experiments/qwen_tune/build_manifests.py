"""Scorer manifests (outside the repo, in qwen-tune/manifests/): banana sets, apple/tomato test crops, negatives."""

import json
import random

import data_v5 as D
from paths import CLASSIFIER_DIR, QWEN_DIR

M = QWEN_DIR / "manifests"
CL = CLASSIFIER_DIR


def save(name, rows):
    json.dump(rows, open(M / f"p_{name}.json", "w"), indent=1)
    print(name, len(rows))


for k in ["clean", "bg", "bg_new", "bg_new2", "wb", "blur"]:
    src = json.load(open(M / f"r3_{k}.json"))
    rows = []
    for r in src:
        if r["expected_status"] == "assessed":
            rows.append(
                {
                    "id": r["image_id"],
                    "path": r["path"],
                    "expected_status": "assessed",
                    "expected_produce": "banana",
                    "expected_ripeness": r["expected_ripeness"],
                }
            )
        elif k == "clean":  # china.jpg, flower.jpg
            rows.append(
                {
                    "id": r["image_id"],
                    "path": r["path"],
                    "expected_status": "unsupported",
                }
            )
    save("banana_" + k, rows)
for produce in ["apple", "tomato"]:
    save(
        produce + "_test",
        [
            {
                "id": p.split("/crops/")[-1],
                "path": p,
                "expected_status": "assessed",
                "expected_produce": produce,
                "expected_ripeness": lab,
            }
            for p, lab, _ in D.read_rows(produce, "test", drop_truncated=False)
        ],
    )
neg = [
    {"id": f.name, "path": str(f), "expected_status": "unsupported"}
    for f in sorted((CL / "bgnew_src").glob("*.jpg"))
]
rng = random.Random(3)
patches = D.bgpool("apple", 140, 240) + D.bgpool("tomato", 140, 240)
neg += [
    {"id": p.split("crops/")[-1], "path": p, "expected_status": "unsupported"}
    for p in rng.sample(patches, 60)
]
neg += [m for m in json.load(open(M / "r3_dark.json"))]
for m in neg:
    if "image_id" in m:
        m["id"] = m.pop("image_id")
save("negatives", neg)
