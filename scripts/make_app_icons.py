"""Render the RipeWise ripeness-dial logo into the app's icon and splash PNGs.

Geometry mirrors mobile/src/ui/logo.tsx (48x48 viewBox). Needs only Pillow:

    uv run --with pillow python scripts/make_app_icons.py

Writes into mobile/assets/: icon.png, adaptive-foreground.png,
adaptive-monochrome.png, splash-icon.png and favicon.png. The adaptive
background is the flat colour set in mobile/app.json.
"""

import math
from pathlib import Path

from PIL import Image, ImageDraw

ASSETS = Path(__file__).resolve().parent.parent / "mobile" / "assets"
GREEN = (0x26, 0x74, 0x47)
PALE = (0x88, 0xE0, 0xA2)
WHITE = (255, 255, 255)

CX, CY, R, STROKE = 24.0, 27.0, 11.0, 4.5
DASH = 48.0  # of the circle circumference, starting at 12 o'clock, clockwise
# Mark extents inside the 48-unit tile, used to centre and size it.
BOX = (CX - R - STROKE / 2, 6.0, CX + R + STROKE / 2, CY + R + STROKE / 2)
SS = 4  # supersampling factor


def _bezier(p0, p1, p2, p3, n=24):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        pts.append(
            tuple(
                u**3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t**3 * d
                for a, b, c, d in zip(p0, p1, p2, p3)
            )
        )
    return pts


LEAF = _bezier((24, 14), (24, 9), (27, 6), (32, 6)) + _bezier(
    (32, 6), (32, 11), (29, 14), (24, 14)
)


def draw_mark(size, mark_px, ring_alpha=0.45, partial=WHITE, pale=PALE):
    """Return an RGBA layer with the mark centred, its tallest side mark_px."""
    big = size * SS
    scale = mark_px * SS / (BOX[3] - BOX[1])
    ox = big / 2 - scale * (BOX[0] + BOX[2]) / 2
    oy = big / 2 - scale * (BOX[1] + BOX[3]) / 2

    def pt(x, y):
        return (ox + x * scale, oy + y * scale)

    def ring_box(extra=0.0):
        r = R + extra
        (x0, y0), (x1, y1) = pt(CX - r, CY - r), pt(CX + r, CY + r)
        return [x0, y0, x1, y1]

    w = max(1, round(STROKE * scale))

    base = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    faint = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    ImageDraw.Draw(faint).ellipse(ring_box(STROKE / 2), outline=pale + (255,), width=w)
    faint.putalpha(faint.getchannel("A").point(lambda a: int(a * ring_alpha)))
    base.alpha_composite(faint)

    d = ImageDraw.Draw(base)
    sweep = math.degrees(DASH / R)
    d.arc(ring_box(STROKE / 2), -90, -90 + sweep, fill=partial + (255,), width=w)
    for deg in (-90, -90 + sweep):
        rad = math.radians(deg)
        ex, ey = pt(CX + R * math.cos(rad), CY + R * math.sin(rad))
        cr = STROKE / 2 * scale
        d.ellipse([ex - cr, ey - cr, ex + cr, ey + cr], fill=partial + (255,))
    d.polygon([pt(*p) for p in LEAF], fill=partial + (255,))
    return base.resize((size, size), Image.LANCZOS)


def draw_tile(size, radius_frac=13 / 48, mark_frac=0.60, full_bleed=False):
    big = size * SS
    tile = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    r = 0 if full_bleed else radius_frac * big
    ImageDraw.Draw(tile).rounded_rectangle(
        [0, 0, big - 1, big - 1], radius=r, fill=GREEN + (255,)
    )
    tile = tile.resize((size, size), Image.LANCZOS)
    tile.alpha_composite(draw_mark(size, size * mark_frac))
    return tile


def main():
    ASSETS.mkdir(exist_ok=True)
    # iOS icon: full-bleed, no alpha (the system rounds the corners).
    draw_tile(1024, full_bleed=True).convert("RGB").save(ASSETS / "icon.png")
    # Android adaptive: mark inside the central 66% safe zone, transparent.
    draw_mark(1024, 600).save(ASSETS / "adaptive-foreground.png")
    draw_mark(1024, 600, partial=WHITE, pale=WHITE).save(
        ASSETS / "adaptive-monochrome.png"
    )
    # Splash: the rounded tile on the app canvas colour (set in app.json).
    draw_tile(1024, mark_frac=0.62).save(ASSETS / "splash-icon.png")
    draw_tile(96, mark_frac=0.66).save(ASSETS / "favicon.png")


if __name__ == "__main__":
    main()
