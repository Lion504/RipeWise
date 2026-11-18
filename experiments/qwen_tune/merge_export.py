"""Write a HF-format copy of the base checkpoint with the tuned tensors replaced.

usage: merge_export.py CKPT_NAME   (reads qwen-tune/ckpt/NAME/tensors.pt, writes qwen-tune/merged/NAME/)
Tensors are written in bf16, the base checkpoint's own dtype.
"""

import shutil
import sys
from pathlib import Path

import torch
from common import BASE, OUT
from safetensors.torch import load_file, save_file

name = sys.argv[1]
new = torch.load(OUT / "ckpt" / name / "tensors.pt")
dst = OUT / "merged" / name
dst.mkdir(parents=True, exist_ok=True)
base = Path(BASE)
for f in base.iterdir():
    if f.name.startswith("model.safetensors"):
        continue
    shutil.copy(f.resolve(), dst / f.name)
sd = load_file(str(next(base.glob("model.safetensors-*.safetensors"))))
for k, v in new.items():
    assert k in sd, k
    assert sd[k].shape == v.shape
    sd[k] = v.to(torch.bfloat16).contiguous()
save_file(sd, str(dst / "model.safetensors"), metadata={"format": "pt"})
print("wrote", dst, "tensors replaced:", list(new))
