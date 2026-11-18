"""Evaluate a checkpoint on a split: metrics, predictions CSV, ONNX export + parity,
size/params, 1-thread CPU latency, and a robustness check (brightness shift, background padding, centre crop).
Run with --split test only once per round for the config chosen on val."""

import argparse
import os
import time

import numpy as np
import pandas as pd
import torch
import train as tr
from common import CLASSES, OUT_DIR, load_images, load_split, report
from PIL import Image, ImageEnhance


def perturb(imgs, kind, seed=0):
    rng = np.random.RandomState(seed)
    out = []
    for im in imgs:
        if kind == "dark":
            im = ImageEnhance.Brightness(im).enhance(0.65)
        elif kind == "bright":
            im = ImageEnhance.Brightness(im).enhance(1.35)
        elif kind == "pad":  # shrink to 70% and pad with a random flat colour
            c = tuple(int(v) for v in rng.randint(0, 256, 3))
            s = int(im.width * 0.7)
            bg = Image.new("RGB", im.size, c)
            bg.paste(im.resize((s, s)), ((im.width - s) // 2, (im.height - s) // 2))
            im = bg
        elif kind == "crop":  # centre crop 70% then back up
            m = int(im.width * 0.15)
            im = im.crop((m, m, im.width - m, im.height - m)).resize(im.size)
        out.append(im)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tag", required=True)
    ap.add_argument("--split", default="val")
    ap.add_argument("--onnx", action="store_true")
    ap.add_argument("--robust", action="store_true")
    ap.add_argument("--hard", action="store_true")
    a = ap.parse_args()
    ck = torch.load(f"{OUT_DIR}/ckpt/{a.tag}.pt", map_location="cpu")
    args = ck["args"]
    size = args["size"]
    model = tr.make_model(args["model"], pretrained=False)
    model.load_state_dict(ck["state"])
    model.to(tr.dev)
    p, y, df = load_split(a.split)
    imgs = load_images(p)
    logits = tr.predict(model, imgs, size)
    pred = logits.argmax(1).numpy()
    report(y, pred, f"{a.tag} {a.split}")
    os.makedirs(f"{OUT_DIR}/preds", exist_ok=True)
    out = df[["image_id", "label"]].copy()
    out["pred"] = [CLASSES[i] for i in pred]
    for i, c in enumerate(CLASSES):
        out["logit_" + c] = logits[:, i].numpy()
    out.to_csv(f"{OUT_DIR}/preds/{a.tag}_{a.split}.csv", index=False)
    model.cpu().eval()
    params = sum(q.numel() for q in model.parameters())
    print(f"params {params / 1e6:.2f}M")
    x1 = torch.randn(1, 3, size, size)
    torch.set_num_threads(1)
    with torch.no_grad():
        for _ in range(5):
            model(x1)
        t = time.time()
        for _ in range(30):
            model(x1)
    print(f"torch CPU 1-thread latency {(time.time() - t) / 30 * 1000:.1f} ms")
    if a.onnx:
        import onnxruntime as ort

        path = f"{OUT_DIR}/ckpt/{a.tag}.onnx"
        torch.onnx.export(
            model,
            x1,
            path,
            input_names=["input"],
            output_names=["logits"],
            opset_version=17,
            dynamo=False,
        )
        print(
            f"onnx size {os.path.getsize(path) / 1e6:.2f} MB; pt size {os.path.getsize(f'{OUT_DIR}/ckpt/{a.tag}.pt') / 1e6:.2f} MB"
        )
        so = ort.SessionOptions()
        so.intra_op_num_threads = 1
        so.inter_op_num_threads = 1
        sess = ort.InferenceSession(path, so, providers=["CPUExecutionProvider"])
        tf = tr.eval_tf(size)

        def run(ims):
            return np.concatenate(
                [sess.run(None, {"input": tf(im)[None].numpy()})[0] for im in ims]
            )

        ol = run(imgs)
        op = ol.argmax(1)
        print(
            f"ONNX vs torch predictions identical: {bool((op == pred).all())}  max|logit diff| {np.abs(ol - logits.numpy()).max():.2e}"
        )
        report(y, op, f"{a.tag} {a.split} ONNX")
        for _ in range(5):
            sess.run(None, {"input": x1.numpy()})
        t = time.time()
        for _ in range(30):
            sess.run(None, {"input": x1.numpy()})
        print(
            f"onnxruntime CPU 1-thread latency {(time.time() - t) / 30 * 1000:.1f} ms"
        )
        if a.hard:
            from hardset import load_hard

            model.to(tr.dev)
            for k, (im, yy) in load_hard(a.split).items():
                tp = tr.predict(model, im, size).argmax(1).numpy()
                op2 = run(im).argmax(1)
                print(
                    f"hard {k}: torch {(tp == yy).sum()}/{len(yy)}  onnx {(op2 == yy).sum()}/{len(yy)}  onnx==torch preds {bool((tp == op2).all())}"
                )
                report(yy, op2, f"{a.tag} {a.split} {k}")
                pd.DataFrame(
                    dict(
                        file=k,
                        label=[CLASSES[i] for i in yy],
                        pred=[CLASSES[i] for i in op2],
                    )
                ).to_csv(f"{OUT_DIR}/preds/{a.tag}_{a.split}_{k}.csv", index=False)
        if a.robust:
            for k in ("dark", "bright", "pad", "crop"):
                pr = np.concatenate(
                    [
                        sess.run(None, {"input": tf(im)[None].numpy()})[0]
                        for im in perturb(imgs, k)
                    ]
                ).argmax(1)
                print(f"robust {k}: {(pr == y).sum()}/{len(y)}")


if __name__ == "__main__":
    main()
