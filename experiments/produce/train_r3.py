"""Round 3 tomato training: tight crops, ordinal-aware loss, background paste + colour-cast augmentation, cosine schedule.

train: fit on split=train, save checkpoint + val probabilities (test untouched).
final: evaluate the declared final candidates on val and test once, write preds CSVs, ONNX parity/size/latency.
"""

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
from paths import ROOT
from PIL import Image
from sklearn.metrics import confusion_matrix, f1_score
from torchvision import transforms as T

CLASSES = ["green", "half-ripe", "fully-ripe"]
N = 3
ALL_CLASSES = {"tomato": CLASSES, "apple": ["immature", "semi-mature", "mature"]}


def set_produce(p):
    global CLASSES
    CLASSES = ALL_CLASSES[p]


MEAN, STD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)
dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
GREY = (124, 116, 104)


def load(crops, split):
    df = pd.read_csv(f"{ROOT}/crops/{crops}/{split}.csv")
    y = df["class"].map(CLASSES.index).to_numpy()
    return (
        [Image.open(f"{ROOT}/crops/{crops}/{p}").convert("RGB") for p in df.crop_path],
        y,
        df,
    )


class Aug:
    """bg paste (p) -> colour cast (p) -> RRC / flips / rotation / brightness+contrast. No hue or saturation jitter."""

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
        if (
            self.bgs and random.random() < self.p_bg
        ):  # shrink-and-paste on a real field background (banana-track idea)
            bg = random.choice(self.bgs).resize(im.size, Image.BILINEAR)
            s = random.uniform(0.65, 0.9)
            w, h = max(8, int(im.width * s)), max(8, int(im.height * s))
            ox, oy = random.randint(0, im.width - w), random.randint(0, im.height - h)
            bg = bg.copy()
            bg.paste(im.resize((w, h), Image.BILINEAR), (ox, oy))
            im = bg
        if random.random() < self.p_cast:  # mild warm / cool per-channel gains
            k = random.uniform(0.04, 0.10) * random.choice([1, -1])
            a = np.asarray(im, np.float32) * np.array([1 + k, 1.0, 1 - k], np.float32)
            im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
        return self.tf(im)


def eval_tf(size):
    return T.Compose([T.Resize((size, size)), T.ToTensor(), T.Normalize(MEAN, STD)])


class DS(torch.utils.data.Dataset):
    def __init__(self, imgs, y, tf):
        self.imgs, self.y, self.tf = imgs, y, tf

    def __len__(self):
        return len(self.imgs)

    def __getitem__(self, i):
        return self.tf(self.imgs[i]), int(self.y[i])


def soft_targets(y, adj=0.1):
    """0.9 on the true stage, 0.1 shared between adjacent stages (all of it on the one neighbour at the ends)."""
    t = torch.zeros(len(y), N, device=y.device)
    for i in range(N):
        nb = [j for j in (i - 1, i + 1) if 0 <= j < N]
        m = y == i
        t[m, i] = 1 - adj
        for j in nb:
            t[m, j] = adj / len(nb)
    return t


def make_model(name):
    return timm.create_model(name, pretrained=True, num_classes=N, drop_rate=0.2)


def probs(model, imgs, size, bs=64):
    model.eval()
    tf, out = eval_tf(size), []
    with torch.no_grad():
        for i in range(0, len(imgs), bs):
            x = torch.stack([tf(im) for im in imgs[i : i + bs]]).to(dev)
            out.append(F.softmax(model(x).float(), 1).cpu())
    return torch.cat(out).numpy()


def metrics(y, p):
    pred = p.argmax(1)
    cm = confusion_matrix(y, pred, labels=range(N))
    return dict(
        acc=float((pred == y).mean()),
        f1=float(f1_score(y, pred, average="macro", labels=range(N))),
        per_class_correct=[int(cm[i, i]) for i in range(N)],
        per_class_total=[int(c) for c in cm.sum(1)],
        cm=cm.tolist(),
    )


def cmd_train(a):
    set_produce(a.produce)
    random.seed(a.seed)
    torch.manual_seed(a.seed)
    np.random.seed(a.seed)
    tr, ty, _ = load(a.crops, "train")
    va, vy, _ = load(a.crops, "val")
    lo, hi = map(int, a.bg_range.split(":"))
    bgs = (
        [
            Image.open(f).convert("RGB")
            for f in sorted(glob.glob(f"{ROOT}/crops/{a.bgpool}/*.jpg"))[lo:hi]
        ]
        if a.p_bg > 0
        else []
    )
    model = make_model(a.model).to(dev)
    cnt = np.bincount(ty, minlength=N).astype(float)
    w = torch.tensor(cnt.sum() / (N * cnt), dtype=torch.float32, device=dev)
    dl = torch.utils.data.DataLoader(
        DS(tr, ty, Aug(a.size, bgs, a.p_bg, a.p_cast)),
        batch_size=32,
        shuffle=True,
        num_workers=2,
        drop_last=True,
        persistent_workers=False,
    )
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=0.02)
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
        for x, y in dl:
            x, y = x.to(dev), y.to(dev)
            lp = F.log_softmax(model(x), 1)
            ce = -(w[y][:, None] * soft_targets(y) * lp).sum(1).mean()
            l1 = ((lp.exp() * idx).sum(1) - y.float()).abs().mean() / (
                N - 1
            )  # expected-stage L1
            loss = ce + a.l1 * l1
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tl += loss.item()
        msg = f"ep {ep + 1}/{a.epochs} loss {tl / len(dl):.4f}"
        if (ep + 1) % 10 == 0 or ep + 1 == a.epochs:
            msg += f" val acc {(probs(model, va, a.size).argmax(1) == vy).mean():.4f}"
        print(msg, flush=True)
    pv = probs(model, va, a.size)
    m = metrics(vy, pv)
    print(
        f"[{a.tag}] train {time.time() - t0:.0f}s val acc {m['acc']:.4f} macroF1 {m['f1']:.4f} per-class {m['per_class_correct']}/{m['per_class_total']}"
    )
    os.makedirs(f"{ROOT}/ckpt", exist_ok=True)
    torch.save(dict(state=model.state_dict(), args=vars(a)), f"{ROOT}/ckpt/{a.tag}.pt")
    np.save(f"{ROOT}/ckpt/{a.tag}.val_probs.npy", pv)
    json.dump(dict(args=vars(a), val=m), open(f"{ROOT}/ckpt/{a.tag}.val.json", "w"))


def load_ckpt(tag):
    ck = torch.load(f"{ROOT}/ckpt/{tag}.pt", map_location="cpu")
    m = make_model(ck["args"]["model"])
    m.load_state_dict(ck["state"])
    return m.eval(), ck["args"]


def write_preds(name, split, df, y, p, prefix="tomato_r3"):
    o = pd.DataFrame(
        {
            "crop_path": df.crop_path,
            "label": [CLASSES[i] for i in y],
            "pred": [CLASSES[i] for i in p.argmax(1)],
        }
    )
    for i, c in enumerate(CLASSES):
        o["p_" + c] = p[:, i].round(4)
    o.to_csv(f"{ROOT}/preds/{prefix}_{name}_{split}.csv", index=False)


def cmd_final(a):
    import onnxruntime as ort

    set_produce(a.produce)
    os.makedirs(f"{ROOT}/preds", exist_ok=True)
    tags = a.tags.split(",")
    single = a.single
    crops = a.crops
    va, vy, vdf = load(crops, "val")
    te, ty, tdf = load(crops, "test")
    hard = {}
    for kind in a.hard.split(",") if a.hard else []:
        hard[kind] = {sp: load(f"{crops}_hard/{kind}", sp)[0] for sp in ["val", "test"]}
    cache = {}
    for t in tags:
        m, ar = load_ckpt(t)
        m = m.to(dev)
        cache[t] = (
            m,
            ar["size"],
            probs(m, va, ar["size"]),
            probs(m, te, ar["size"]),
            {k: {sp: probs(m, v[sp], ar["size"]) for sp in v} for k, v in hard.items()},
        )
    rep = {"crops": crops}
    for name, group in [("single", [single]), ("ens3", tags)]:
        pv = np.mean([cache[t][2] for t in group], 0)
        pt = np.mean([cache[t][3] for t in group], 0)
        write_preds(name, "val", vdf, vy, pv, a.prefix)
        write_preds(name, "test", tdf, ty, pt, a.prefix)
        r = dict(tags=group, val=metrics(vy, pv), test=metrics(ty, pt), hard={})
        for k in hard:
            for sp, (yy, dff) in {"val": (vy, vdf), "test": (ty, tdf)}.items():
                ph = np.mean([cache[t][4][k][sp] for t in group], 0)
                write_preds(name, f"{sp}_{k}", dff, yy, ph, a.prefix)
                r["hard"][f"{k}_{sp}"] = metrics(yy, ph)
        size_mb, lat, _par, onnx_p = 0.0, 0.0, 0, []
        for t in group:
            m, s = cache[t][0].cpu().eval(), cache[t][1]
            path = f"{ROOT}/ckpt/{t}.onnx"
            torch.onnx.export(
                m,
                torch.zeros(1, 3, s, s),
                path,
                input_names=["x"],
                output_names=["logits"],
                dynamic_axes={"x": {0: "b"}, "logits": {0: "b"}},
                opset_version=17,
                dynamo=False,
            )
            size_mb += os.path.getsize(path) / 1e6
            so = ort.SessionOptions()
            so.intra_op_num_threads = so.inter_op_num_threads = 1
            sess = ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])
            tf = eval_tf(s)
            xs = torch.stack([tf(im) for im in te]).numpy()
            lg = np.concatenate(
                [
                    sess.run(None, {"x": xs[i : i + 64]})[0]
                    for i in range(0, len(xs), 64)
                ]
            )
            e = np.exp(lg - lg.max(1, keepdims=True))
            onnx_p.append(e / e.sum(1, keepdims=True))
            for _ in range(5):
                sess.run(None, {"x": xs[:1]})
            ts = []
            for _ in range(50):
                t0 = time.perf_counter()
                sess.run(None, {"x": xs[:1]})
                ts.append(time.perf_counter() - t0)
            lat += float(np.median(ts)) * 1000
        po = np.mean(onnx_p, 0)
        r["onnx"] = dict(
            size_mb=size_mb,
            latency_ms_1thread_batch1_this_mac=lat,
            n_pred_diff_vs_torch=int((po.argmax(1) != pt.argmax(1)).sum()),
            max_prob_abs_diff=float(np.abs(po - pt).max()),
        )
        r["params_total"] = sum(
            sum(p.numel() for p in cache[t][0].parameters()) for t in group
        )
        rep[name] = r
    json.dump(rep, open(f"{ROOT}/ckpt/{a.out}.final.json", "w"), indent=1)
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["train", "final"])
    ap.add_argument("--crops", default="tomato_tight")
    ap.add_argument("--model", default="mobilenetv3_large_100")
    ap.add_argument("--epochs", type=int, default=30)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--size", type=int, default=224)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--p_bg", type=float, default=0.3)
    ap.add_argument("--p_cast", type=float, default=0.3)
    ap.add_argument("--l1", type=float, default=0.3)
    ap.add_argument("--tag", default="")
    ap.add_argument("--tags", default="")
    ap.add_argument("--single", default="")
    ap.add_argument("--out", default="tomato_r3")
    ap.add_argument("--produce", default="tomato")
    ap.add_argument("--bgpool", default="tomato_bgpool")
    ap.add_argument("--bg_range", default="0:100000")
    ap.add_argument("--hard", default="")
    ap.add_argument("--prefix", default="tomato_r3")
    a = ap.parse_args()
    {"train": cmd_train, "final": cmd_final}[a.cmd](a)
