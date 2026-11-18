"""Fine-tune an ImageNet-pretrained timm backbone for 4-class ripeness.
Trains on split=train (or trainval with --trainval, used for CV folds / final refit),
evaluates on val only. Test is never touched here (see evaluate.py)."""

import argparse
import json
import os
import time

import numpy as np
import timm
import torch
import torch.nn.functional as F
from bgaug import RandomBgPaste, WBJitter
from common import MEAN, OUT_DIR, STD, load_images, load_split, report
from torchvision import transforms as T

dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")


def train_tf(size, bgaug=0.0, wb=0.0):
    # No hue/saturation jitter: colour is the ripeness cue.
    pre = ([RandomBgPaste(bgaug)] if bgaug > 0 else []) + (
        [WBJitter(wb)] if wb > 0 else []
    )
    return T.Compose(
        pre
        + [
            T.RandomResizedCrop(size, scale=(0.6, 1.0), ratio=(0.85, 1.18)),
            T.RandomHorizontalFlip(),
            T.RandomVerticalFlip(0.2),
            T.RandomRotation(15, fill=(124, 116, 104)),
            T.ColorJitter(brightness=0.2, contrast=0.2),
            T.ToTensor(),
            T.Normalize(MEAN, STD),
        ]
    )


def eval_tf(size):
    return T.Compose([T.Resize((size, size)), T.ToTensor(), T.Normalize(MEAN, STD)])


class DS(torch.utils.data.Dataset):
    def __init__(self, imgs, y, tf):
        self.imgs, self.y, self.tf = imgs, y, tf

    def __len__(self):
        return len(self.imgs)

    def __getitem__(self, i):
        return self.tf(self.imgs[i]), int(self.y[i])


def ordinal_soft(y, n=4, eps=0.1, sigma=0.7):
    """Soft targets: neighbouring stages get a little mass (ordinal-aware smoothing)."""
    idx = torch.arange(n, device=y.device)[None, :].float()
    w = torch.exp(-((idx - y[:, None].float()) ** 2) / (2 * sigma**2))
    w = w / w.sum(1, keepdim=True)
    onehot = F.one_hot(y, n).float()
    return (1 - eps) * onehot + eps * w


def make_model(name, pretrained=True):
    return timm.create_model(name, pretrained=pretrained, num_classes=4, drop_rate=0.2)


def predict(model, imgs, size, bs=64):
    model.eval()
    tf = eval_tf(size)
    out = []
    with torch.no_grad():
        for i in range(0, len(imgs), bs):
            x = torch.stack([tf(im) for im in imgs[i : i + bs]]).to(dev)
            out.append(model(x).float().cpu())
    return torch.cat(out)


def fit(
    name,
    tr_imgs,
    tr_y,
    epochs,
    lr,
    size,
    smooth,
    seed,
    log=print,
    val=None,
    bgaug=0.0,
    wb=0.0,
    teachers=None,
    T=3.0,
    alpha=0.7,
):
    torch.manual_seed(seed)
    np.random.seed(seed)
    model = make_model(name).to(dev)
    dl = torch.utils.data.DataLoader(
        DS(tr_imgs, tr_y, train_tf(size, bgaug, wb)),
        batch_size=32,
        shuffle=True,
        num_workers=2,
        drop_last=True,
        persistent_workers=True,
    )
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.02)
    total = epochs * len(dl)
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt, max_lr=lr, total_steps=total, pct_start=0.15
    )
    for ep in range(epochs):
        model.train()
        tl = 0
        for x, y in dl:
            x, y = x.to(dev), y.to(dev)
            logits = model(x)
            tgt = (
                ordinal_soft(y)
                if smooth == "ordinal"
                else F.one_hot(y, 4).float() * 0.9 + 0.1 / 4
                if smooth == "uniform"
                else F.one_hot(y, 4).float()
            )
            loss = -(tgt * F.log_softmax(logits, 1)).sum(1).mean()
            if teachers:  # distillation: soft targets from the averaged teachers on the same augmented batch
                with torch.no_grad():
                    pt = sum(F.softmax(t(x) / T, 1) for t in teachers) / len(teachers)
                kl = (
                    (pt * (torch.log(pt + 1e-8) - F.log_softmax(logits / T, 1)))
                    .sum(1)
                    .mean()
                    * T
                    * T
                )
                loss = alpha * kl + (1 - alpha) * loss
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tl += loss.item()
        msg = f"ep {ep + 1}/{epochs} loss {tl / len(dl):.4f}"
        if val is not None and ((ep + 1) % 3 == 0 or ep + 1 == epochs):
            p = predict(model, val[0], size).argmax(1).numpy()
            msg += f" val acc {(p == val[1]).mean():.4f}"
        log(msg)
    return model


def score_all(model, size, split):
    """Accuracy on clean + hard variants of a split. Returns dict incl. mean of the four groups ('comb')."""
    from hardset import load_hard

    p, y, _ = load_split(split)
    r = {
        "clean": float(
            (predict(model, load_images(p), size).argmax(1).numpy() == y).mean()
        )
    }
    for k, (im, yy) in load_hard(split).items():
        r[k] = float((predict(model, im, size).argmax(1).numpy() == yy).mean())
    r["comb"] = float(np.mean([r["clean"], r["bg"], r["wb"], r["blur"]]))
    return r


def load_teachers(tags):
    out = []
    for t in [x for x in tags.split(",") if x]:
        ck = torch.load(f"{OUT_DIR}/ckpt/{t}.pt", map_location="cpu")
        m = make_model(ck["args"]["model"], pretrained=False)
        m.load_state_dict(ck["state"])
        out.append(m.to(dev).eval())
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--model", default="mobilenetv3_large_100")
    ap.add_argument("--epochs", type=int, default=15)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--size", type=int, default=224)
    ap.add_argument("--smooth", default="none", choices=["none", "uniform", "ordinal"])
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--bgaug", type=float, default=0.0)
    ap.add_argument("--wb", type=float, default=0.0)
    ap.add_argument(
        "--teachers", default="", help="comma-separated checkpoint tags to distil from"
    )
    ap.add_argument("--T", type=float, default=3.0)
    ap.add_argument("--alpha", type=float, default=0.7)
    ap.add_argument("--tag", required=True)
    ap.add_argument(
        "--trainval", action="store_true", help="train on train+val (no val metric)"
    )
    a = ap.parse_args()
    os.makedirs(f"{OUT_DIR}/ckpt", exist_ok=True)
    tp, ty, _ = load_split("trainval" if a.trainval else "train")
    vp, vy, _ = load_split("val")
    tr, va = load_images(tp), load_images(vp)
    t0 = time.time()
    model = fit(
        a.model,
        tr,
        ty,
        a.epochs,
        a.lr,
        a.size,
        a.smooth,
        a.seed,
        val=(va, vy),
        bgaug=a.bgaug,
        wb=a.wb,
        teachers=load_teachers(a.teachers),
        T=a.T,
        alpha=a.alpha,
    )
    print(f"train time {time.time() - t0:.0f}s")
    p = predict(model, va, a.size).argmax(1).numpy()
    r = report(vy, p, f"{a.tag} val")
    sc = score_all(model, a.size, "val")
    r["hard"] = sc
    print(
        f"[{a.tag}] val clean/bg/wb/blur/comb: "
        + " ".join(f"{k} {v:.3f}" for k, v in sc.items())
    )
    torch.save(
        dict(state=model.state_dict(), args=vars(a)), f"{OUT_DIR}/ckpt/{a.tag}.pt"
    )
    json.dump(dict(args=vars(a), val=r), open(f"{OUT_DIR}/ckpt/{a.tag}.val.json", "w"))


if __name__ == "__main__":
    main()
