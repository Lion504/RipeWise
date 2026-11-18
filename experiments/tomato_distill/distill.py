"""Tomato teacher fine-tuning and distillation into MobileNetV3-large.
  teacher: fine-tune a larger model on the (cleaned) train crops; val probabilities saved; test is never touched here.
  student: MobileNetV3-large trained on hard labels + soft targets from a teacher (KL at temperature T); val probabilities saved.
Train-label cleaning (train split only): drop crops that the earlier 5-fold out-of-fold check contradicts with probability > 0.9."""

import argparse
import glob
import json
import math
import os
import random
import time

import numpy as np
import pandas as pd
import timm
import torch
import torch.nn.functional as F
from paths import OUT, ROOT
from PIL import Image
from sklearn.metrics import confusion_matrix, f1_score
from torchvision import transforms as T

CL = ["green", "half-ripe", "fully-ripe"]
N = 3
MEAN, STD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)
GREY = (124, 116, 104)
dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")


def load(split, clean=False):
    df = pd.read_csv(f"{ROOT}/crops/tomato/{split}.csv")
    y = df["class"].map(CL.index).to_numpy()
    if clean:  # rule: drop train crops whose out-of-fold prediction contradicts the label with probability > 0.9
        oof = np.load(f"{ROOT}/ckpt/tomato_cv.oof.npy")
        bad = (oof.argmax(1) != y) & (oof.max(1) > 0.9)
        print(
            f"cleaning rule: dropping {bad.sum()} of {len(y)} train crops", flush=True
        )
        df, y = df[~bad].reset_index(drop=True), y[~bad]
    return (
        [Image.open(f"{ROOT}/crops/tomato/{p}").convert("RGB") for p in df.crop_path],
        y,
        df,
    )


class Aug:
    """background paste (p=0.3) -> warm/cool cast (p=0.3) -> RRC / flips / rotation / brightness+contrast. No hue or saturation jitter."""

    def __init__(self, size, bgs, p_bg=0.3, p_cast=0.3):
        self.bgs, self.p_bg, self.p_cast = bgs, p_bg, p_cast
        self.tf = T.Compose(
            [
                T.RandomResizedCrop(size, scale=(0.6, 1.0), ratio=(0.85, 1.18)),
                T.RandomHorizontalFlip(),
                T.RandomVerticalFlip(0.2),
                T.RandomRotation(15, fill=GREY),
                T.ColorJitter(brightness=0.2, contrast=0.2),
                T.ToTensor(),
                T.Normalize(MEAN, STD),
            ]
        )

    def __call__(self, im):
        if self.bgs and random.random() < self.p_bg:
            bg = random.choice(self.bgs).resize(im.size, Image.BILINEAR).copy()
            s = random.uniform(0.65, 0.9)
            w, h = max(8, int(im.width * s)), max(8, int(im.height * s))
            bg.paste(
                im.resize((w, h), Image.BILINEAR),
                (random.randint(0, im.width - w), random.randint(0, im.height - h)),
            )
            im = bg
        if random.random() < self.p_cast:
            k = random.uniform(0.04, 0.10) * random.choice([1, -1])
            a = np.asarray(im, np.float32) * np.array([1 + k, 1.0, 1 - k], np.float32)
            im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        return self.tf(im)


class DS(torch.utils.data.Dataset):
    def __init__(self, imgs, y, tf):
        self.imgs, self.y, self.tf = imgs, y, tf

    def __len__(self):
        return len(self.imgs)

    def __getitem__(self, i):
        return self.tf(self.imgs[i]), int(self.y[i])


K = 4  # fixed augmented views per train crop for the cached teacher targets


def view_seed(i, v):
    return 1000 + i * K + v


class ViewDS(torch.utils.data.Dataset):
    """Item = (crop i, fixed view v): the augmentation is re-created from a seed, so the view is identical every time and at any output size."""

    def __init__(self, imgs, y, aug, views=None):
        self.imgs, self.y, self.aug, self.items = imgs, y, aug, views

    def __len__(self):
        return len(self.items) if self.items is not None else len(self.imgs)

    def __getitem__(self, k):
        if self.items is not None:
            i, v = self.items[k]
        else:
            i, v = (
                k,
                random.randrange(K),
            )  # training: one random fixed view of the crop per epoch
        sd = view_seed(i, v)
        random.seed(sd)
        torch.manual_seed(sd)
        return self.aug(self.imgs[i]), int(self.y[i]), i, v


def soft_targets(y, adj=0.1):
    t = torch.zeros(len(y), N, device=y.device)
    for i in range(N):
        nb = [j for j in (i - 1, i + 1) if 0 <= j < N]
        m = y == i
        t[m, i] = 1 - adj
        for j in nb:
            t[m, j] = adj / len(nb)
    return t


def make_model(name, size):
    kw = dict(img_size=size) if "dinov2" in name else {}
    return timm.create_model(name, pretrained=True, num_classes=N, drop_rate=0.2, **kw)


def probs(model, imgs, size, bs=32):
    model.eval()
    tf = T.Compose([T.Resize((size, size)), T.ToTensor(), T.Normalize(MEAN, STD)])
    out = []
    with torch.no_grad():
        for i in range(0, len(imgs), bs):
            out.append(
                F.softmax(
                    model(
                        torch.stack([tf(im) for im in imgs[i : i + bs]]).to(dev)
                    ).float(),
                    1,
                ).cpu()
            )
    return torch.cat(out).numpy()


def metrics(y, p):
    pr = p.argmax(1)
    cm = confusion_matrix(y, pr, labels=range(N))
    return dict(
        acc=float((pr == y).mean()),
        f1=float(f1_score(y, pr, average="macro")),
        per_class=[int(cm[i, i]) for i in range(N)],
        total=[int(c) for c in cm.sum(1)],
        cm=cm.tolist(),
    )


def run(a):
    random.seed(a.seed)
    torch.manual_seed(a.seed)
    np.random.seed(a.seed)
    tr, ty, _ = load("train", clean=not a.raw_labels)
    va, vy, _ = load("val")
    bgs = [
        Image.open(f).convert("RGB")
        for f in sorted(glob.glob(f"{ROOT}/crops/tomato_bgpool/*.jpg"))
    ]
    model = make_model(a.model, a.size).to(dev)
    teacher = []
    for tname in [
        t for t in a.teacher.split(",") if t
    ]:  # one or more teachers; their softened probabilities are averaged
        ck = torch.load(f"{OUT}/{tname}.pt", map_location="cpu")
        t = make_model(ck["args"]["model"], ck["args"]["size"])
        t.load_state_dict(ck["state"])
        teacher.append((t.to(dev).eval(), ck["args"]["size"]))
    cnt = np.bincount(ty, minlength=N).astype(float)
    w = torch.tensor(cnt.sum() / (N * cnt), dtype=torch.float32, device=dev)
    if a.cached:  # teacher targets precomputed on fixed views: (N, K, 3) averaged softened probabilities
        TG = torch.from_numpy(np.load(f"{OUT}/{a.cached}")).float()
        dl = torch.utils.data.DataLoader(
            ViewDS(tr, ty, Aug(a.size, bgs)),
            batch_size=a.bs,
            shuffle=True,
            num_workers=2,
            drop_last=True,
        )
    else:
        dl = torch.utils.data.DataLoader(
            DS(tr, ty, Aug(a.size, bgs)),
            batch_size=a.bs,
            shuffle=True,
            num_workers=2,
            drop_last=True,
        )
    head = [
        p
        for n, p in model.named_parameters()
        if n.startswith(("head", "fc", "classifier", "head_drop"))
    ]
    hid = {id(p) for p in head}
    opt = torch.optim.AdamW(
        [
            {"params": [p for p in model.parameters() if id(p) not in hid], "lr": a.lr},
            {"params": head, "lr": a.lr_head or a.lr},
        ],
        weight_decay=0.02,
    )
    total, warm = a.epochs * len(dl), len(dl)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt,
        lambda s: (
            (s + 1) / warm
            if s < warm
            else 0.5 * (1 + math.cos(math.pi * (s - warm) / max(1, total - warm)))
        ),
    )
    idx = torch.arange(N, device=dev).float()
    t0 = time.time()
    for ep in range(a.epochs):
        model.train()
        tl = 0
        for batch in dl:
            x, y = batch[0].to(dev), batch[1].to(dev)
            lg = model(x)
            lp = F.log_softmax(lg, 1)
            hard = -(w[y][:, None] * soft_targets(y) * lp).sum(1).mean() + 0.3 * (
                (lp.exp() * idx).sum(1) - y.float()
            ).abs().mean() / (N - 1)
            if a.cached:
                pt = TG[batch[2], batch[3]].to(dev)
                kl = (
                    (pt * (torch.log(pt + 1e-8) - F.log_softmax(lg / a.T, 1)))
                    .sum(1)
                    .mean()
                    * a.T
                    * a.T
                )
                loss = a.alpha * kl + (1 - a.alpha) * hard
            elif teacher:
                with torch.no_grad():
                    pt = sum(
                        F.softmax(
                            t(
                                x
                                if x.shape[-1] == ts
                                else F.interpolate(
                                    x,
                                    size=(ts, ts),
                                    mode="bilinear",
                                    align_corners=False,
                                )
                            ).float()
                            / a.T,
                            1,
                        )
                        for t, ts in teacher
                    ) / len(teacher)
                kl = (
                    (pt * (torch.log(pt + 1e-8) - F.log_softmax(lg / a.T, 1)))
                    .sum(1)
                    .mean()
                    * a.T
                    * a.T
                )
                loss = a.alpha * kl + (1 - a.alpha) * hard
            else:
                loss = hard
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tl += loss.item()
        msg = f"ep {ep + 1}/{a.epochs} loss {tl / len(dl):.4f}"
        if (ep + 1) % 5 == 0 or ep + 1 == a.epochs:
            msg += f" val acc {(probs(model, va, a.size).argmax(1) == vy).mean():.4f}"
        print(msg, flush=True)
    pv = probs(model, va, a.size)
    m = metrics(vy, pv)
    print(
        f"[{a.tag}] train {time.time() - t0:.0f}s val acc {m['acc']:.4f} F1 {m['f1']:.4f} per-class {m['per_class']}/{m['total']} confusion {m['cm']}"
    )
    os.makedirs(OUT, exist_ok=True)
    torch.save(dict(state=model.state_dict(), args=vars(a)), f"{OUT}/{a.tag}.pt")
    np.save(f"{OUT}/{a.tag}.val_probs.npy", pv)
    json.dump(
        dict(args=vars(a), val=m, params=sum(p.numel() for p in model.parameters())),
        open(f"{OUT}/{a.tag}.val.json", "w"),
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", required=True)
    ap.add_argument("--tag", required=True)
    ap.add_argument("--size", type=int, default=224)
    ap.add_argument("--epochs", type=int, default=12)
    ap.add_argument("--lr", type=float, default=1e-4)
    ap.add_argument("--lr_head", type=float, default=0.0)
    ap.add_argument("--bs", type=int, default=16)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--teacher", default="")
    ap.add_argument("--T", type=float, default=3.0)
    ap.add_argument("--alpha", type=float, default=0.6)
    ap.add_argument("--raw_labels", action="store_true")
    ap.add_argument("--cached", default="")
    run(ap.parse_args())
