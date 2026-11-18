"""Round 3 retraining data: round 2 mix plus framing / background / colour-cast augmentation of train bananas.

Backgrounds come only from source photos of the produce job's TRAIN rows (never from the
classifier track's bg_new / bg_new2 sources, which the test versions use) and procedural fills.
"""

import csv
import random
from pathlib import Path

import data_v2
import numpy as np
from common import load_split
from data_v2 import PRODUCE, darken, produce_crops
from paths import CLASSIFIER_DIR
from PIL import Image

DATA = PRODUCE.parent / "data"
_bg_srcs = None


def bg_sources():
    global _bg_srcs
    if _bg_srcs is None:
        s = set()
        for d in sorted(PRODUCE.iterdir()):
            f = d / "train.csv"
            if f.exists():
                s |= {r["source_image"] for r in csv.DictReader(open(f))}
        _bg_srcs = sorted(p for p in (str(DATA / x) for x in s) if Path(p).exists())
    return _bg_srcs


def make_bg(rng, size=256):
    r = rng.random()
    if r < 0.5 and bg_sources():
        im = Image.open(bg_sources()[rng.randrange(len(bg_sources()))]).convert("RGB")
        cs = int(rng.uniform(0.3, 0.8) * min(im.size))
        x0, y0 = rng.randrange(im.width - cs + 1), rng.randrange(im.height - cs + 1)
        im = im.crop((x0, y0, x0 + cs, y0 + cs)).resize((size, size), Image.BILINEAR)
        return im.transpose(Image.FLIP_LEFT_RIGHT) if rng.random() < 0.5 else im
    col = np.array([rng.randrange(40, 250) for _ in range(3)], dtype=np.float32)
    a = np.ones((size, size, 3), np.float32) * col
    if r < 0.75:  # stripes
        k = rng.randrange(8, 40)
        a *= (1 + 0.15 * np.sin(np.arange(size) / k * 6.28))[None, :, None]
    else:  # noise
        a += np.random.default_rng(rng.randrange(10**6)).normal(0, 18, a.shape)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def color_cast(img, rng):
    a = np.asarray(img).astype(np.float32) / 255
    gains = np.array([rng.uniform(0.8, 1.25) for _ in range(3)])
    a = np.clip(a * gains, 0, 1) ** rng.uniform(0.8, 1.25)
    return Image.fromarray((a * 255).astype(np.uint8))


def shift_cut(img, rng):
    """Edge-replicated shift so roughly 25-40% of the (centred) banana leaves one side."""
    a = np.asarray(img)
    k = int(256 * rng.uniform(0.18, 0.33))
    side = rng.randrange(4)
    if side >= 2:
        a = a.transpose(1, 0, 2)
    if side % 2 == 0:
        out = np.pad(a, ((0, 0), (0, k), (0, 0)), mode="edge")[:, k:]
    else:
        out = np.pad(a, ((0, 0), (k, 0), (0, 0)), mode="edge")[:, :-k]
    if side >= 2:
        out = out.transpose(1, 0, 2)
    return Image.fromarray(np.ascontiguousarray(out))


def augment(img, rng):
    """One framing augmentation plus an optional colour cast."""
    img = img.resize((256, 256))
    r = rng.random()
    if r < 0.4:  # small frame
        s = rng.uniform(0.2, 0.9)
        m = int(256 * s)
        bg = make_bg(rng)
        bg.paste(
            img.resize((m, m), Image.BILINEAR),
            (rng.randrange(256 - m + 1), rng.randrange(256 - m + 1)),
        )
        img = bg
    elif r < 0.7:  # cut by the frame
        img = shift_cut(img, rng)
    else:  # shrunk onto a real/procedural background
        s = rng.uniform(0.5, 0.85)
        m = int(256 * s)
        bg = make_bg(rng)
        o = ((256 - m) // 2, (256 - m) // 2)
        bg.paste(
            img.resize((m, m), Image.BILINEAR),
            (o[0] + rng.randrange(-8, 9), o[1] + rng.randrange(-8, 9)),
        )
        img = bg
    if rng.random() < 0.5:
        img = color_cast(img, rng)
    return img


AUG_FRAC = 0.6
MODE = "full"


def mild_paste(img, rng):
    """Round 4: banana photo shrunk to 50-85% on a procedural / train-source background."""
    img = img.resize((256, 256))
    s = rng.uniform(0.5, 0.85)
    m = int(256 * s)
    bg = make_bg(rng)
    o = (256 - m) // 2
    bg.paste(
        img.resize((m, m), Image.BILINEAR),
        (o + rng.randrange(-8, 9), o + rng.randrange(-8, 9)),
    )
    return bg


def train_samples(n, seed):
    """n samples with the round 2 class mix; aug bananas carry an rng seed in the 4th field."""
    rng = random.Random(seed)
    bananas = load_split("train")
    nb, npd, nd = round(n * 0.7), round(n * 0.2), n - round(n * 0.7) - round(n * 0.2)
    b = rng.sample(bananas, nb) if nb <= len(bananas) else bananas
    s = [
        (p, "banana", lbl, rng.randrange(10**6) if rng.random() < AUG_FRAC else 0)
        for p, lbl in b
    ]
    prods = produce_crops("train")
    rng.shuffle(prods)
    s += [(p, "produce", "", 0) for p in prods[:npd]]
    s += [(p, "dark", lbl, rng.randrange(1000)) for p, lbl in rng.sample(bananas, nd)]
    rng.shuffle(s)
    return s


def load_image(path, kind, seed):
    img = Image.open(path).convert("RGB")
    if kind == "dark":
        return darken(img, seed)
    if kind == "banana" and seed:
        if MODE == "mild":
            return mild_paste(img, random.Random(seed))
        return augment(img, random.Random(seed))
    return img


# val versions: the classifier track's val sets (read only), first K images of each kind
HARD_KINDS = ["bg_new2", "wb", "bg"]
H = str(CLASSIFIER_DIR / "hard") + "/"


def hard_val(k=30):
    out = {}
    for fn, kinds in (("manifest_val.csv", HARD_KINDS),):
        rows = list(csv.DictReader(open(H + fn)))
        for kind in kinds:
            sub = [r for r in rows if r["kind"] == kind]
            random.Random(5).shuffle(sub)
            out[kind] = [(H + r["file"], "banana", r["label"], 0) for r in sub[:k]]
    return out


def evaluate_v3(model, proc):
    model.eval()
    res = data_v2.evaluate_v2(model, proc)
    hv = hard_val()
    for kind, rows in hv.items():
        ok = ab = 0
        for s in rows:
            st, pred = data_v2.decide(model, proc, s)
            ok += pred == s[2]
            ab += pred is None
        res[f"hard_{kind}"] = [ok, len(rows), ab]
    return res
