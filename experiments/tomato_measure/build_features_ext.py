import features as ft
import numpy as np
import pandas as pd
from paths import CROPS, OUT
from PIL import Image

df = pd.read_csv(f"{OUT}/outline_manifest.csv")
M = np.load(f"{OUT}/grabcut_masks.npz")
imgs = [np.asarray(Image.open(f"{CROPS}/{p}").convert("RGB")) for p in df.crop_path]
for name, corr in (("none", False), ("sog6", True)):
    np.savez(
        f"{OUT}/featext_{name}.npz",
        ext=np.stack(
            [
                ft.measure_ext(im, M[p.replace("/", "|")], corr)
                for im, p in zip(imgs, df.crop_path)
            ]
        ),
    )
    print(name, flush=True)
