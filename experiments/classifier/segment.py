"""Phone-sized banana segmenter (LRASPP MobileNetV3-large, ImageNet backbone) trained on the Mask R-CNN pseudo-masks.
Training uses the same background-paste augmentation as the classifier (mask follows the shrunk photo)."""

import argparse
import os
import time

import bgaug
import numpy as np
import pandas as pd
import torch
import torch.nn.functional as F
from common import MEAN, OUT_DIR, SPLITS_CSV, STD, load_split
from PIL import Image
from scipy import ndimage
from torchvision.models import MobileNet_V3_Large_Weights
from torchvision.models.segmentation import lraspp_mobilenet_v3_large

dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
MASKS = f"{OUT_DIR}/masks"
SEG_CKPT = f"{OUT_DIR}/ckpt/seg_lraspp.pt"
SPLITS = SPLITS_CSV


def load_masks(split, min_score=0.5):
    """Return images, masks (bool), image_ids for photos whose pseudo-mask is reliable (score >= min_score)."""
    paths, y, df = load_split(split)
    man = pd.read_csv(f"{MASKS}/manifest.csv").set_index("image_id")
    imgs, ms, ids = [], [], []
    for p, iid in zip(paths, df.image_id):
        if man.score[iid] >= min_score and man.area_frac[iid] > 0.02:
            imgs.append(Image.open(p).convert("RGB").resize((256, 256)))
            ms.append(
                np.asarray(
                    Image.open(f"{MASKS}/{man.file[iid]}").resize(
                        (256, 256), Image.NEAREST
                    )
                )
                > 127
            )
            ids.append(iid)
    return imgs, ms, ids


def paste_aug(img, mask, rng, p=0.6):
    """Shrink photo + mask (0.5-1) and paste at a random offset on a random background."""
    if rng.random() > p:
        return img, mask
    n = img.width
    s = rng.uniform(0.5, 1.0)
    m = max(8, int(n * s))
    kind = rng.choice(["solid", "stripes", "noise"], p=[0.5, 0.25, 0.25])
    color = None
    if kind != "noise" and rng.random() < 0.5:
        color = np.clip(
            np.asarray(list(bgaug.NAMED.values())[rng.integers(0, 5)], np.float32)
            * rng.uniform(0.8, 1.15)
            + rng.normal(0, 10, 3),
            0,
            255,
        )
    if (
        rng.random() < 0.4
    ):  # real-photo-like clutter: smooth gradient + noise background
        a = rng.integers(0, 256, 3)
        b = rng.integers(0, 256, 3)
        t = np.linspace(0, 1, n)[None, :, None]
        bg = Image.fromarray(
            np.clip(a * (1 - t) + b * t + rng.normal(0, 12, (n, n, 3)), 0, 255).astype(
                np.uint8
            )
        )
    else:
        bg = bgaug.make_bg(rng, n, kind, color)
    ox, oy = int(rng.integers(0, n - m + 1)), int(rng.integers(0, n - m + 1))
    bg.paste(img.resize((m, m), Image.BILINEAR), (ox, oy))
    mm = np.zeros((n, n), bool)
    mm[oy : oy + m, ox : ox + m] = (
        np.asarray(
            Image.fromarray(mask.astype(np.uint8) * 255).resize((m, m), Image.NEAREST)
        )
        > 127
    )
    return bg, mm


def _plain_bg(rng, n):
    kind = rng.choice(["solid", "stripes", "noise", "grad"], p=[0.35, 0.2, 0.2, 0.25])
    color = None
    if kind in ("solid", "stripes") and rng.random() < 0.5:
        color = np.clip(
            np.asarray(list(bgaug.NAMED.values())[rng.integers(0, 5)], np.float32)
            * rng.uniform(0.8, 1.15)
            + rng.normal(0, 10, 3),
            0,
            255,
        )
    if kind == "grad":
        a = rng.integers(0, 256, 3)
        b = rng.integers(0, 256, 3)
        t = np.linspace(0, 1, n)[None, :, None]
        return Image.fromarray(
            np.clip(a * (1 - t) + b * t + rng.normal(0, 12, (n, n, 3)), 0, 255).astype(
                np.uint8
            )
        )
    return bgaug.make_bg(rng, n, kind, color)


def _other_bg(rng, others, y_i, n):
    """Random crop of a training photo of another class, taken where that photo's own banana mask is (almost) absent."""
    imgs, ms, ys = others
    cand = np.nonzero(np.asarray(ys) != y_i)[0]
    for _ in range(8):
        k = int(rng.choice(cand))
        cs = int(rng.uniform(0.3, 0.8) * 256)
        x0, y0 = int(rng.integers(0, 256 - cs + 1)), int(rng.integers(0, 256 - cs + 1))
        if ms[k][y0 : y0 + cs, x0 : x0 + cs].mean() < 0.01:
            bg = (
                imgs[k]
                .resize((256, 256))
                .crop((x0, y0, x0 + cs, y0 + cs))
                .resize((n, n), Image.BILINEAR)
            )
            return bg.transpose(Image.FLIP_LEFT_RIGHT) if rng.random() < 0.5 else bg
    return None


def paste_aug2(img, mask, rng, others, y_i, p=0.85, two=True):
    """Scale/position augmentation: photo pasted at 15-100% of the frame, off-centre, on procedural backgrounds or crops of other-class
    training photos; sometimes a second (other-class) training banana is added at another size, and both bananas are labelled as mask."""
    if rng.random() > p:
        return img, mask
    n = 256
    s = float(np.exp(rng.uniform(np.log(0.15), np.log(1.0))))
    m = max(24, int(n * s))
    bg = _other_bg(rng, others, y_i, n) if rng.random() < 0.4 else None
    if bg is None:
        bg = _plain_bg(rng, n)
    mm = np.zeros((n, n), bool)

    def put(im, mk, size, ox, oy):
        bg.paste(im.resize((size, size), Image.BILINEAR), (ox, oy))
        mm[oy : oy + size, ox : ox + size] |= (
            np.asarray(
                Image.fromarray(mk.astype(np.uint8) * 255).resize(
                    (size, size), Image.NEAREST
                )
            )
            > 127
        )

    ox, oy = int(rng.integers(0, n - m + 1)), int(rng.integers(0, n - m + 1))
    box1 = (ox, oy, ox + m, oy + m)
    if (
        two and rng.random() < 0.25
    ):  # second banana, different class, different size, no overlap with the first
        imgs, ms, ys = others
        k = int(rng.choice(np.nonzero(np.asarray(ys) != y_i)[0]))
        m2 = (
            max(24, int(m * rng.uniform(0.3, 0.7)))
            if m > 100
            else min(n - 1, int(m * rng.uniform(1.3, 2.2)) + 24)
        )
        for _ in range(20):
            x2, y2 = int(rng.integers(0, n - m2 + 1)), int(rng.integers(0, n - m2 + 1))
            if (
                x2 + m2 <= box1[0]
                or x2 >= box1[2]
                or y2 + m2 <= box1[1]
                or y2 >= box1[3]
            ):
                put(imgs[k], ms[k], m2, x2, y2)
                break
    put(img, mask, m, ox, oy)
    return bg, mm


def to_tensor(imgs):
    a = np.stack([np.asarray(i, np.float32) / 255 for i in imgs])
    a = (a - np.array(MEAN)) / np.array(STD)
    return torch.from_numpy(a.transpose(0, 3, 1, 2).astype(np.float32))


def make_model(pretrained=True):
    return lraspp_mobilenet_v3_large(
        weights=None,
        weights_backbone=MobileNet_V3_Large_Weights.IMAGENET1K_V1
        if pretrained
        else None,
        num_classes=2,
    )


def segment(model, imgs, bs=32):
    """Predict boolean masks (n,H,W). Keeps the largest connected component and fills holes."""
    model.eval()
    out = []
    with torch.no_grad():
        for i in range(0, len(imgs), bs):
            x = to_tensor([im.resize((256, 256)) for im in imgs[i : i + bs]]).to(dev)
            pr = model(x)["out"].argmax(1).cpu().numpy().astype(bool)
            for j, m in enumerate(pr):
                lab, n = ndimage.label(m)
                if n > 1:
                    m = lab == (np.argmax(ndimage.sum(m, lab, range(1, n + 1))) + 1)
                out.append(ndimage.binary_fill_holes(m))
    return out


def iou(a, b):
    return float((a & b).sum() / max((a | b).sum(), 1))


def val_sets():
    imgs, ms, ids = load_masks("val")
    rng = np.random.default_rng(99)
    pasted = [paste_aug(i, m, rng, p=1.0) for i, m in zip(imgs, ms)]
    return {
        "clean": (imgs, ms),
        "pasted": ([p[0] for p in pasted], [p[1] for p in pasted]),
    }


def train_segmenter(
    imgs, ms, epochs=25, seed=0, V=None, log=print, aug="v1", labels=None
):
    """Train the outline model on photos + pseudo-masks (same recipe as main)."""
    from PIL import ImageEnhance

    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    model = make_model().to(dev)
    bs = 16
    opt = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=0.01)
    steps = epochs * (len(imgs) // bs)
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt, max_lr=1e-3, total_steps=steps, pct_start=0.15
    )
    for ep in range(epochs):
        model.train()
        perm = rng.permutation(len(imgs))
        tl = 0
        for b in range(len(imgs) // bs):
            xs, mk = [], []
            for k in perm[b * bs : (b + 1) * bs]:
                im, m = imgs[k], ms[k]
                if rng.random() < 0.5:
                    im, m = im.transpose(Image.FLIP_LEFT_RIGHT), m[:, ::-1]
                if rng.random() < 0.5:
                    ang = rng.uniform(-20, 20)
                    im = im.rotate(ang, fillcolor=(124, 116, 104))
                    m = (
                        np.asarray(
                            Image.fromarray(m.astype(np.uint8) * 255).rotate(ang)
                        )
                        > 127
                    )
                m = np.ascontiguousarray(m)
                im, m = (
                    paste_aug(im, m, rng)
                    if aug == "v1"
                    else paste_aug2(im, m, rng, (imgs, ms, labels), labels[k])
                )
                if rng.random() < 0.5:
                    im = ImageEnhance.Contrast(
                        ImageEnhance.Brightness(im).enhance(rng.uniform(0.8, 1.2))
                    ).enhance(rng.uniform(0.8, 1.2))
                xs.append(im)
                mk.append(m)
            x = to_tensor(xs).to(dev)
            t = torch.from_numpy(np.stack(mk).astype(np.int64)).to(dev)
            loss = F.cross_entropy(model(x)["out"], t)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tl += loss.item()
        msg = f"ep {ep + 1}/{epochs} loss {tl / (len(imgs) // bs):.4f}"
        if V is not None and (ep + 1) % 5 == 0:
            for k, (vi, vm) in V.items():
                pm = segment(model, vi)
                msg += (
                    f" val IoU {k} {np.mean([iou(p, g) for p, g in zip(pm, vm)]):.3f}"
                )
        log(msg)
    return model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=25)
    ap.add_argument("--aug", default="v1")
    a = ap.parse_args()
    imgs, ms, ids = load_masks("train")
    print("train photos with usable masks:", len(imgs), flush=True)
    lab = pd.read_csv(SPLITS).set_index("image_id").label
    labels = [["unripe", "turning", "ripe", "overripe"].index(lab[i]) for i in ids]
    model = train_segmenter(
        imgs,
        ms,
        a.epochs,
        0,
        val_sets(),
        log=lambda s: print(s, flush=True),
        aug=a.aug,
        labels=labels,
    )
    ck = SEG_CKPT if a.aug == "v1" else SEG_CKPT.replace(".pt", "_v2.pt")
    os.makedirs(f"{OUT_DIR}/ckpt", exist_ok=True)
    torch.save(model.state_dict(), ck)
    model.cpu().eval()
    torch.set_num_threads(1)
    x = torch.randn(1, 3, 256, 256)
    with torch.no_grad():
        for _ in range(3):
            model(x)
        t0 = time.time()
        for _ in range(10):
            model(x)
    print(
        f"params {sum(p.numel() for p in model.parameters()) / 1e6:.2f}M  file {os.path.getsize(ck) / 1e6:.1f} MB  CPU 1-thread {(time.time() - t0) * 100:.0f} ms @256"
    )


if __name__ == "__main__":
    main()
