"""Pass-1 validation manifest (val splits only): apple val, tomato val, banana val, bg-pool patches 120-139,
procedural images, darkened/blurred val fruit (expected 'unclear')."""

import json
import random

from data_v5 import proc_bg
from paths import CROPS, QWEN_DIR
from PIL import Image, ImageEnhance, ImageFilter
from score_stage_v6 import rows_for

D = QWEN_DIR / "manifests_v6"
(D / "img").mkdir(parents=True, exist_ok=True)
m = []
for fr in ("apple", "tomato", "banana"):
    for p, lbl in rows_for(fr, "val"):
        m.append(
            {
                "id": p,
                "path": p,
                "expected_status": "assessed",
                "expected_produce": fr,
                "expected_ripeness": lbl,
            }
        )
for pool in ("apple", "tomato"):
    for i in range(120, 140):
        p = str(CROPS / f"{pool}_bgpool" / f"bg_{i:04d}.jpg")
        m.append({"id": p, "path": p, "expected_status": "unsupported"})
for i in range(10):
    p = D / "img" / f"proc{i}.png"
    proc_bg(777000 + i, 256).save(p)
    m.append({"id": p.name, "path": str(p), "expected_status": "unsupported"})
rng = random.Random(5)
fr = [x for x in m if x.get("expected_produce")]
for i, x in enumerate(rng.sample(fr, 18)):
    img = (
        Image.open(x["path"])
        .convert("RGB")
        .filter(ImageFilter.GaussianBlur(10 + i % 5))
    )
    img = ImageEnhance.Brightness(img).enhance(0.005)
    p = D / "img" / f"dark{i}.png"
    img.save(p)
    m.append({"id": p.name, "path": str(p), "expected_status": "unclear"})
json.dump(m, open(D / "p1_val.json", "w"))
print(len(m))
