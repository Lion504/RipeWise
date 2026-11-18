"""Plain reference implementation of the banana ripeness candidate, for porting.
Inference uses only numpy and the outline model (ONNX, run with onnxruntime); no torch, scikit-learn, scipy or Pillow.

Steps (all on a 256x256 RGB image):
 1. shades-of-gray (p=6) colour correction of the whole photo
 2. outline model (ONNX, 3x256x256 normalised input, 2-class logits) -> banana mask (largest blob, holes filled)
 3. peel measurements inside the mask (HSV fractions, dark spots, end colour, mean Lab, mask area)
 4. standardise + logistic regression (weights in JSON) -> stage probabilities
Usage:  ref = RipenessRef("seg_lraspp.onnx", "candidate_lr.json");  out = ref.classify(rgb_uint8_array)
Photos that are not 256x256 are resized with a plain bilinear resize (not bit-identical to Pillow; 256x256 input is exact)."""

import json
from collections import deque

import numpy as np

MEAN = np.array((0.485, 0.456, 0.406))
STD = np.array((0.229, 0.224, 0.225))
T = dict(
    green_h=(65, 170),
    yellow_h=(30, 65),
    min_s=0.28,
    yellow_min_v=0.35,
    brown_v=0.30,
    brown_h=35,
    brown_max_v=0.65,
    spot_drop=0.12,
    spot_min_px=4,
    end_frac=0.2,
)
CROSS = ((-1, 0), (1, 0), (0, -1), (0, 1))


def resize256(a):
    h, w = a.shape[:2]
    if (h, w) == (256, 256):
        return a
    ys = np.clip((np.arange(256) + 0.5) * h / 256 - 0.5, 0, h - 1)
    xs = np.clip((np.arange(256) + 0.5) * w / 256 - 0.5, 0, w - 1)
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    y1, x1 = np.minimum(y0 + 1, h - 1), np.minimum(x0 + 1, w - 1)
    fy, fx = (ys - y0)[:, None, None], (xs - x0)[None, :, None]
    a = a.astype(np.float64)
    out = (a[y0][:, x0] * (1 - fx) + a[y0][:, x1] * fx) * (1 - fy) + (
        a[y1][:, x0] * (1 - fx) + a[y1][:, x1] * fx
    ) * fy
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def crop_to_outline(img, mask, margin=0.15):
    """(Experiment only: the crop pass tried in round 6 is not part of the candidate.) Square crop around the outline's bounding box (side = longer box side x (1 + 2 margin), at least 32 px), edge-replicated beyond the
    photo, bilinearly resampled to 256x256. An empty outline returns the photo unchanged."""
    ys, xs = np.nonzero(mask)
    if len(ys) < 50:
        return img
    side = max(xs.max() - xs.min() + 1, ys.max() - ys.min() + 1) * (1 + 2 * margin)
    side = max(side, 32.0)
    x0, y0 = (
        (xs.min() + xs.max() + 1) / 2 - side / 2,
        (ys.min() + ys.max() + 1) / 2 - side / 2,
    )
    sx = np.clip(x0 + (np.arange(256) + 0.5) * side / 256 - 0.5, 0, 255)
    sy = np.clip(y0 + (np.arange(256) + 0.5) * side / 256 - 0.5, 0, 255)
    xa, ya = np.floor(sx).astype(int), np.floor(sy).astype(int)
    xb, yb = np.minimum(xa + 1, 255), np.minimum(ya + 1, 255)
    fx, fy = (sx - xa)[None, :, None], (sy - ya)[:, None, None]
    a = img.astype(np.float64)
    out = (a[ya][:, xa] * (1 - fx) + a[ya][:, xb] * fx) * (1 - fy) + (
        a[yb][:, xa] * (1 - fx) + a[yb][:, xb] * fx
    ) * fy
    return np.clip(np.rint(out), 0, 255).astype(np.uint8)


def shades_of_gray(a, p=6):
    f = a.astype(np.float32) / 255
    e = (f.reshape(-1, 3) ** p).mean(0) ** (1 / p)
    g = e.mean() / np.maximum(e, 1e-3)
    return (np.clip(f * g, 0, 1) * 255).astype(np.uint8)


def label4(mask):
    """4-connected component labels (0 = background) and sizes."""
    lab = np.zeros(mask.shape, np.int32)
    sizes = [0]
    n = 0
    H, W = mask.shape
    for y, x in zip(*np.nonzero(mask)):
        if lab[y, x]:
            continue
        n += 1
        lab[y, x] = n
        q = deque([(y, x)])
        c = 0
        while q:
            cy, cx = q.popleft()
            c += 1
            for dy, dx in CROSS:
                ny, nx = cy + dy, cx + dx
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n
                    q.append((ny, nx))
        sizes.append(c)
    return lab, np.array(sizes)


def erode(m, it):
    for _ in range(it):
        p = np.pad(m, 1, constant_values=False)
        m = m & p[:-2, 1:-1] & p[2:, 1:-1] & p[1:-1, :-2] & p[1:-1, 2:]
    return m


def fill_holes(m):
    """Fill background regions not connected to the image border."""
    lab, sizes = label4(~m)
    border = set(
        lab[0].tolist() + lab[-1].tolist() + lab[:, 0].tolist() + lab[:, -1].tolist()
    )
    out = m.copy()
    for i in range(1, len(sizes)):
        if i not in border:
            out |= lab == i
    return out


def gauss5(v, sigma=5.0, truncate=4.0):
    r = int(truncate * sigma + 0.5)
    x = np.arange(-r, r + 1)
    k = np.exp(-0.5 * (x / sigma) ** 2)
    k /= k.sum()

    def conv(a, axis):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (r, r)
        ap = np.pad(a, pad, mode="symmetric")
        return sum(
            k[i] * np.take(ap, np.arange(i, i + a.shape[axis]), axis=axis)
            for i in range(2 * r + 1)
        )

    return conv(conv(v.astype(np.float64), 0), 1).astype(np.float32)


def hsv_like_pillow(a):
    """Hue in degrees, saturation and value in 0..1, computed like Pillow's 8-bit HSV conversion."""
    r, g, b = [a[..., i].astype(np.float32) for i in range(3)]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    cr = mx - mn
    ok = cr > 0
    s = np.where(ok, cr / np.where(mx > 0, mx, 1), 0).astype(np.float32)
    d = np.where(ok, cr, 1)
    rc, gc, bc = (mx - r) / d, (mx - g) / d, (mx - b) / d
    h = np.where(r == mx, bc - gc, np.where(g == mx, 2.0 + rc - bc, 4.0 + gc - rc))
    h = np.where(ok, np.mod(h / 6.0 + 1.0, 1.0), 0)
    H8, S8 = (
        np.floor(h * 255.0).astype(np.float32),
        np.floor(s * 255.0).astype(np.float32),
    )
    return H8 * 360 / 255, S8 / 255, mx / 255


def rgb2lab(a):
    a = a / 255.0
    a = np.where(a > 0.04045, ((a + 0.055) / 1.055) ** 2.4, a / 12.92)
    m = np.array(
        [[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]
    )
    xyz = a @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack(
        [
            116 * f[..., 1] - 16,
            500 * (f[..., 0] - f[..., 1]),
            200 * (f[..., 1] - f[..., 2]),
        ],
        -1,
    )


def measure(img, mask):
    if mask.sum() < 200:
        mask = np.ones((256, 256), bool)
    inner = erode(mask, 2)
    if inner.sum() < 100:
        inner = mask
    h, s, v = hsv_like_pillow(img)
    green = (
        (h >= T["green_h"][0]) & (h < T["green_h"][1]) & (s >= T["min_s"]) & (v > 0.2)
    )
    yellow = (
        (h >= T["yellow_h"][0])
        & (h < T["yellow_h"][1])
        & (s >= T["min_s"])
        & (v >= T["yellow_min_v"])
    )
    brown = (v < T["brown_v"]) | (
        (h < T["brown_h"]) & (s >= T["min_s"]) & (v < T["brown_max_v"])
    )
    n = inner.sum()
    dark = (v < gauss5(v) - T["spot_drop"]) & erode(inner, 3)
    sizes = label4(dark)[1][1:]
    big = sizes[sizes >= T["spot_min_px"]]
    ys, xs = np.nonzero(inner)
    pts = np.stack([xs, ys], 1).astype(float)
    pts -= pts.mean(0)
    ax = np.linalg.eigh(np.cov(pts.T))[1][:, -1]
    pr = pts @ ax
    lo, hi = np.quantile(pr, [T["end_frac"], 1 - T["end_frac"]])
    g = green[ys, xs]
    ends = [g[pr <= lo].mean(), g[pr >= hi].mean()]
    L = rgb2lab(img.astype(np.float32))
    return np.array(
        [
            green[inner].mean(),
            yellow[inner].mean(),
            brown[inner].mean(),
            len(big),
            big.sum() / n,
            np.mean(ends),
            np.max(ends),
            L[..., 0][inner].mean(),
            L[..., 1][inner].mean(),
            L[..., 2][inner].mean(),
            mask.mean(),
        ]
    )


class RipenessRef:
    def __init__(self, onnx_path, lr_json_path):
        import onnxruntime as ort

        so = ort.SessionOptions()
        so.intra_op_num_threads = 1
        self.sess = ort.InferenceSession(
            onnx_path, so, providers=["CPUExecutionProvider"]
        )
        w = json.load(open(lr_json_path))
        self.w = {
            k: np.array(w[k]) if k in ("mean", "scale", "coef", "intercept") else w[k]
            for k in w
        }

    def outline(self, rgb):
        x = (
            ((rgb.astype(np.float32) / 255 - MEAN) / STD)
            .astype(np.float32)
            .transpose(2, 0, 1)[None]
        )
        m = self.sess.run(None, {"input": x})[0][0].argmax(0).astype(bool)
        lab, sizes = label4(m)
        if len(sizes) > 2:
            m = lab == (np.argmax(sizes[1:]) + 1)
        return fill_holes(m)

    def classify(self, rgb):
        """rgb: HxWx3 uint8. Returns dict(stage, probs, measurements, mask)."""
        img = shades_of_gray(resize256(np.asarray(rgb, np.uint8)))
        mask = self.outline(img)
        f = measure(img, mask)
        z = ((f - self.w["mean"]) / self.w["scale"]) @ self.w["coef"].T + self.w[
            "intercept"
        ]
        p = np.exp(z - z.max())
        p /= p.sum()
        return dict(
            stage=self.w["classes"][int(p.argmax())],
            probs=dict(zip(self.w["classes"], p.tolist())),
            measurements=dict(zip(self.w["features"], f.tolist())),
            mask=mask,
        )
