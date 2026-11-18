"""Teacher targets on K=4 fixed augmented views of every cleaned train crop (inference only, one teacher at a time, batch 16).
Output: $OUT/targets_T3.npy, shape (N, K, 3) = average over the teachers of softmax(logits / T) with T=3, in the order of the cleaned train crops."""

import glob
import sys

import distill as d
import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image

T = 3.0


def main():
    tr, ty, _ = d.load("train", clean=True)
    bgs = [
        Image.open(f).convert("RGB")
        for f in sorted(glob.glob(f"{d.ROOT}/crops/tomato_bgpool/*.jpg"))
    ]
    ds = d.ViewDS(
        tr,
        ty,
        d.Aug(224, bgs),
        views=[(i, v) for i in range(len(tr)) for v in range(d.K)],
    )
    dl = torch.utils.data.DataLoader(ds, batch_size=16, shuffle=False, num_workers=2)
    acc = np.zeros((len(tr), d.K, 3), np.float32)
    names = sys.argv[1:] or ["teach_dino", "teach_convnext"]
    for name in names:
        ck = torch.load(f"{d.OUT}/{name}.pt", map_location="cpu")
        m = d.make_model(ck["args"]["model"], ck["args"]["size"])
        m.load_state_dict(ck["state"])
        m = m.to(d.dev).eval()
        with torch.no_grad():
            for x, y, i, v in dl:
                acc[i.numpy(), v.numpy()] += F.softmax(
                    m(x.to(d.dev)).float() / T, 1
                ).cpu().numpy() / len(names)
        del m
        torch.mps.empty_cache()
        print(name, "done", flush=True)
    np.save(f"{d.OUT}/targets_T3.npy", acc)
    hard = acc.argmax(2)
    print(
        "teacher-average view accuracy vs train labels:",
        float((hard == ty[:, None]).mean()),
    )


if __name__ == "__main__":
    main()
