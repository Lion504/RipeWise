import json
import time

from common import OUT, evaluate, load_model, load_split

model, proc = load_model()
for split in ["val"]:
    t = time.time()
    r = evaluate(model, proc, load_split(split))
    r["seconds"] = time.time() - t
    print(split, json.dumps(r))
    json.dump(r, open(OUT / f"baseline_{split}.json", "w"))
