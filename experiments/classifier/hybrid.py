"""Hybrid: MobileNetV3-large classifier fed the masked photo (background set to grey).
Training photos are masked with the pseudo-masks (eroded / as-is / dilated) and with the segmenter's masks, so the classifier
tolerates mask errors. At test time the masks come from the segmenter only. Selection on val (mean of 5 accuracies)."""

import argparse

import numpy as np
import segment as sg
import torch
import train as tr
from common import OUT_DIR, load_images, load_split
from evalsets import fmt, score
from PIL import Image
from scipy import ndimage

GREY = (128, 128, 128)


def apply_mask(img, mask):
    img = img.resize((256, 256))
    if mask.sum() < 200:
        return img  # empty mask: keep the whole photo
    a = np.asarray(img).copy()
    a[~mask] = GREY
    return Image.fromarray(a)


def load_seg():
    m = sg.make_model(False)
    m.load_state_dict(torch.load(sg.SEG_CKPT, map_location="cpu"))
    return m.to(sg.dev).eval()


def masked_prob_fn(model, seg, size):
    def fn(imgs):
        masks = sg.segment(seg, imgs)
        return torch.softmax(
            tr.predict(model, [apply_mask(i, m) for i, m in zip(imgs, masks)], size), 1
        ).numpy()

    return fn


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="mobilenetv3_large_100")
    ap.add_argument("--epochs", type=int, default=6)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--tag", default="hyb_l_s0")
    ap.add_argument("--test", action="store_true")
    a = ap.parse_args()
    seg = load_seg()
    p, y, df = load_split("train")
    imgs = load_images(p)
    import pandas as pd

    man = pd.read_csv(f"{sg.MASKS}/manifest.csv").set_index("image_id")
    pm = [
        np.asarray(
            Image.open(f"{sg.MASKS}/{man.file[i]}").resize((256, 256), Image.NEAREST)
        )
        > 127
        if man.score[i] >= 0.5
        else np.zeros((256, 256), bool)
        for i in df.image_id
    ]
    smask = sg.segment(seg, imgs)
    X, Y = [], []
    for im, m, s, lab in zip(imgs, pm, smask, y):
        for mk in (
            m,
            s,
            ndimage.binary_dilation(m, iterations=4),
            ndimage.binary_erosion(m, iterations=2),
        ):
            X.append(apply_mask(im, mk))
            Y.append(lab)
    print("training images:", len(X), flush=True)
    vp, vy, _ = load_split("val")
    model = tr.fit(
        a.model, X, np.array(Y), a.epochs, 1e-3, 224, "none", a.seed, bgaug=0.0
    )
    torch.save(
        dict(state=model.state_dict(), args=dict(model=a.model, size=224)),
        f"{OUT_DIR}/ckpt/{a.tag}.pt",
    )
    r, _ = score(masked_prob_fn(model, seg, 224), "val")
    print(f"{a.tag} val: {fmt(r)}")
    if a.test:
        r, preds = score(
            masked_prob_fn(model, seg, 224), "test", verbose=True, name=a.tag
        )
        print(f"{a.tag} TEST: {fmt(r)}")


if __name__ == "__main__":
    main()
