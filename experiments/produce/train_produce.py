"""Train / evaluate a MobileNetV3 ripeness classifier on the apple or tomato crops.

train: fit on split=train, report val (never touches test). Saves checkpoint + val probabilities.
cv:    5-fold grouped CV on train only -> out-of-fold probabilities (label-noise estimate).
test:  evaluate chosen checkpoint(s) on test once, ONNX export + equality check + latency.
"""

import argparse
import json
import os
import time

import numpy as np
import pandas as pd
import timm
import torch
import torch.nn.functional as F
from paths import ROOT
from PIL import Image
from sklearn.metrics import confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold
from torchvision import transforms as T

CLASSES = {
    "apple": ["immature", "semi-mature", "mature"],
    "tomato": ["green", "half-ripe", "fully-ripe"],
}
MEAN, STD = (0.485, 0.456, 0.406), (0.229, 0.224, 0.225)
dev = torch.device("mps" if torch.backends.mps.is_available() else "cpu")


def load(produce, split):
    df = pd.read_csv(f"{ROOT}/crops/{produce}/{split}.csv")
    y = df["class"].map(CLASSES[produce].index).to_numpy()
    imgs = [
        Image.open(f"{ROOT}/crops/{produce}/{p}").convert("RGB") for p in df.crop_path
    ]
    return imgs, y, df


def train_tf(size):
    # no hue / saturation jitter: colour is the ripeness cue
    return T.Compose(
        [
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


def make_model(name, n):
    return timm.create_model(name, pretrained=True, num_classes=n, drop_rate=0.2)


def probs(model, imgs, size, bs=64):
    model.eval()
    tf, out = eval_tf(size), []
    with torch.no_grad():
        for i in range(0, len(imgs), bs):
            x = torch.stack([tf(im) for im in imgs[i : i + bs]]).to(dev)
            out.append(F.softmax(model(x).float(), 1).cpu())
    return torch.cat(out).numpy()


def metrics(y, p, n):
    pred = p.argmax(1)
    cm = confusion_matrix(y, pred, labels=range(n))
    return dict(
        acc=float((pred == y).mean()),
        f1=float(f1_score(y, pred, average="macro", labels=range(n))),
        per_class_correct=[int(cm[i, i]) for i in range(n)],
        per_class_total=[int(c) for c in cm.sum(1)],
        cm=cm.tolist(),
    )


def fit(name, imgs, y, n, epochs, lr, size, seed, log=print, val=None):
    torch.manual_seed(seed)
    np.random.seed(seed)
    model = make_model(name, n).to(dev)
    cnt = np.bincount(y, minlength=n).astype(float)
    w = torch.tensor(
        cnt.sum() / (n * cnt), dtype=torch.float32, device=dev
    )  # inverse-frequency class weights
    dl = torch.utils.data.DataLoader(
        DS(imgs, y, train_tf(size)),
        batch_size=32,
        shuffle=True,
        num_workers=2,
        drop_last=True,
        persistent_workers=False,
    )
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.02)
    sched = torch.optim.lr_scheduler.OneCycleLR(
        opt, max_lr=lr, total_steps=epochs * len(dl), pct_start=0.15
    )
    for ep in range(epochs):
        model.train()
        tl = 0
        for x, yy in dl:
            x, yy = x.to(dev), yy.to(dev)
            loss = F.cross_entropy(model(x), yy, weight=w, label_smoothing=0.1)
            opt.zero_grad()
            loss.backward()
            opt.step()
            sched.step()
            tl += loss.item()
        msg = f"ep {ep + 1}/{epochs} loss {tl / len(dl):.4f}"
        if val is not None and ((ep + 1) % 5 == 0 or ep + 1 == epochs):
            msg += f" val acc {(probs(model, val[0], size).argmax(1) == val[1]).mean():.4f}"
        log(msg, flush=True)
    return model


def cmd_train(a):
    n = len(CLASSES[a.produce])
    tr, ty, _ = load(a.produce, "train")
    va, vy, _ = load(a.produce, "val")
    t0 = time.time()
    model = fit(a.model, tr, ty, n, a.epochs, a.lr, a.size, a.seed, val=(va, vy))
    pv = probs(model, va, a.size)
    m = metrics(vy, pv, n)
    print(
        f"[{a.tag}] train {time.time() - t0:.0f}s val acc {m['acc']:.4f} macroF1 {m['f1']:.4f} per-class {m['per_class_correct']}/{m['per_class_total']}"
    )
    os.makedirs(f"{ROOT}/ckpt", exist_ok=True)
    torch.save(dict(state=model.state_dict(), args=vars(a)), f"{ROOT}/ckpt/{a.tag}.pt")
    np.save(f"{ROOT}/ckpt/{a.tag}.val_probs.npy", pv)
    json.dump(
        dict(args=vars(a), val=m, params=sum(p.numel() for p in model.parameters())),
        open(f"{ROOT}/ckpt/{a.tag}.val.json", "w"),
    )


def cmd_cv(a):
    n = len(CLASSES[a.produce])
    tr, ty, df = load(a.produce, "train")
    oof = np.zeros((len(tr), n))
    skf = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=0)
    for k, (i, j) in enumerate(skf.split(np.zeros(len(ty)), ty, df.group.to_numpy())):
        model = fit(
            a.model, [tr[x] for x in i], ty[i], n, a.epochs, a.lr, a.size, a.seed
        )
        oof[j] = probs(model, [tr[x] for x in j], a.size)
        print(f"fold {k} acc {(oof[j].argmax(1) == ty[j]).mean():.4f}", flush=True)
    np.save(f"{ROOT}/ckpt/{a.tag}.oof.npy", oof)
    pred = oof.argmax(1)
    conf = oof.max(1)
    cls = CLASSES[a.produce]
    bad = np.where((pred != ty) & (conf > 0.9))[0]
    pairs = {}
    for b in bad:
        k = f"{cls[ty[b]]} -> {cls[pred[b]]}"
        pairs[k] = pairs.get(k, 0) + 1
    rep = dict(
        oof_acc=float((pred == ty).mean()),
        n=len(ty),
        confident_disagreements=len(bad),
        by_pair=pairs,
        oof=metrics(ty, oof, n),
    )
    json.dump(rep, open(f"{ROOT}/ckpt/{a.tag}.cv.json", "w"), indent=1)
    print(json.dumps(rep, indent=1))
    from PIL import ImageDraw

    top = bad[np.argsort(-conf[bad])][:40]
    cell, cols = 160, 8
    sheet = Image.new(
        "RGB",
        (cols * cell, ((len(top) + cols - 1) // cols) * (cell + 28)),
        (30, 30, 30),
    )
    d = ImageDraw.Draw(sheet)
    for q, b in enumerate(top):
        im = tr[b].copy()
        im.thumbnail((cell - 4, cell - 4))
        x, y0 = (q % cols) * cell, (q // cols) * (cell + 28)
        sheet.paste(im, (x + 2, y0 + 28))
        d.text((x + 3, y0 + 2), f"label {cls[ty[b]]}", fill=(255, 255, 0))
        d.text(
            (x + 3, y0 + 14), f"pred {cls[pred[b]]} {conf[b]:.2f}", fill=(255, 120, 120)
        )
    sheet.save(f"{ROOT}/crops/{a.produce}/label_noise_top40.jpg", quality=90)


def load_ckpt(tag, n):
    ck = torch.load(f"{ROOT}/ckpt/{tag}.pt", map_location="cpu")
    ar = ck["args"]
    m = make_model(ar["model"], n)
    m.load_state_dict(ck["state"])
    return m.eval(), ar["size"]


def cmd_test(a):
    import onnxruntime as ort

    n = len(CLASSES[a.produce])
    te, ty, _ = load(a.produce, "test")
    va, vy, _ = load(a.produce, "val")
    tags = a.tags.split(",")
    models = [load_ckpt(t, n) for t in tags]

    def ens(imgs):
        return np.mean([probs(m.to(dev), imgs, s) for m, s in models], 0)

    rep = dict(tags=tags)
    rep["val"] = metrics(vy, ens(va), n)
    pt = ens(te)
    rep["test"] = metrics(ty, pt, n)
    rep["params_total"] = sum(sum(p.numel() for p in m.parameters()) for m, _ in models)
    # ONNX (CPU) export, same-prediction check, 1-thread latency
    onnx_probs, size_mb, lat = [], 0.0, 0.0
    for t, (m, s) in zip(tags, models):
        m = m.cpu().eval()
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
        so.intra_op_num_threads = 1
        so.inter_op_num_threads = 1
        sess = ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])
        xs = torch.stack([eval_tf(s)(im) for im in te]).numpy()
        lg = np.concatenate(
            [sess.run(None, {"x": xs[i : i + 64]})[0] for i in range(0, len(xs), 64)]
        )
        e = np.exp(lg - lg.max(1, keepdims=True))
        onnx_probs.append(e / e.sum(1, keepdims=True))
        one = xs[:1]
        for _ in range(5):
            sess.run(None, {"x": one})
        ts = []
        for _ in range(50):
            t0 = time.perf_counter()
            sess.run(None, {"x": one})
            ts.append(time.perf_counter() - t0)
        lat += float(np.median(ts)) * 1000
    po = np.mean(onnx_probs, 0)
    rep["onnx"] = dict(
        size_mb=size_mb,
        latency_ms_1thread_batch1_this_mac=lat,
        same_test_predictions=bool((po.argmax(1) == pt.argmax(1)).all()),
        n_diff=int((po.argmax(1) != pt.argmax(1)).sum()),
        max_prob_abs_diff=float(np.abs(po - pt).max()),
    )
    json.dump(rep, open(f"{ROOT}/ckpt/{a.out}.test.json", "w"), indent=1)
    print(json.dumps(rep, indent=1))


def cmd_valens(a):
    """Average val probabilities of several finished runs (seed ensemble) for model selection."""
    n = len(CLASSES[a.produce])
    _, vy, _ = load(a.produce, "val")
    p = np.mean(
        [np.load(f"{ROOT}/ckpt/{t}.val_probs.npy") for t in a.tags.split(",")], 0
    )
    m = metrics(vy, p, n)
    json.dump(dict(tags=a.tags, val=m), open(f"{ROOT}/ckpt/{a.out}.val.json", "w"))
    print(a.out, m["acc"], m["f1"], m["per_class_correct"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd", choices=["train", "cv", "test", "valens"])
    ap.add_argument("--produce", required=True, choices=["apple", "tomato"])
    ap.add_argument("--model", default="mobilenetv3_large_100")
    ap.add_argument("--epochs", type=int, default=25)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--size", type=int, default=224)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--tag", default="")
    ap.add_argument("--tags", default="")
    ap.add_argument("--out", default="")
    a = ap.parse_args()
    {"train": cmd_train, "cv": cmd_cv, "test": cmd_test, "valens": cmd_valens}[a.cmd](a)
