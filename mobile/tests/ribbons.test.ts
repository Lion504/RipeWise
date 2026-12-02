import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BAND_WIDTHS,
  CALM_BLUR,
  GLASS_BLUR,
  GLASS_SATURATION,
  HAIRLINE_WIDTH,
  PAGE,
  RIBBON_COLOURS,
  RIBBON_PATHS,
  STRIPED_COLOURS,
  backdropSize,
  backdropSvg,
  mix,
  ribbonStrokes,
  type BackdropKind,
  type RibbonScheme,
  type RibbonStroke,
  type RibbonVariant,
} from "../src/ui/ribbons";

const widths = (strokes: RibbonStroke[]) => strokes.map((s) => s.width);
const colours = (strokes: RibbonStroke[]) => strokes.map((s) => s.color);

describe("mix", () => {
  test("amount 0 keeps the colour and 1 gives the target", () => {
    expect(mix("#5CC474", "#FFFFFF", 0)).toBe("#5CC474");
    expect(mix("#5CC474", "#FFFFFF", 1)).toBe("#FFFFFF");
  });
  test("mixes each channel and writes upper-case hex", () => {
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(mix("#94DB95", "#FFFFFF", 0.5)).toBe("#CAEDCA");
    expect(mix("#17493A", "#0A0C0B", 0.45)).toBe("#112E25");
    expect(mix("#0a0c0b", "#ffffff", 0.2)).toBe("#3B3D3C");
  });
  test("keeps two digits for small channels", () => {
    expect(mix("#0F2B22", "#000000", 0.5)).toBe("#081611");
  });
  test("an amount outside 0 to 1 is limited", () => {
    expect(mix("#102030", "#FFFFFF", -1)).toBe("#102030");
    expect(mix("#102030", "#FFFFFF", 2)).toBe("#FFFFFF");
  });
});

describe("ribbon colours", () => {
  test("the striped colours are the design values", () => {
    expect(RIBBON_COLOURS.light.home).toEqual(STRIPED_COLOURS.light);
    expect(RIBBON_COLOURS.dark.home).toEqual(STRIPED_COLOURS.dark);
    expect(STRIPED_COLOURS.light.middle).toEqual([
      "#F9D0C6",
      "#F28570",
      "#E9604F",
      "#F7A24E",
    ]);
    expect(STRIPED_COLOURS.dark.bottom).toEqual([
      "#2E2A10",
      "#5A4E16",
      "#8A741C",
      "#B89A2A",
    ]);
  });
  test("calm colours are the first 2, 3 and 3 striped colours, mixed", () => {
    for (const scheme of ["light", "dark"] as const) {
      const calm = RIBBON_COLOURS[scheme].calm;
      expect(calm.top).toHaveLength(2);
      expect(calm.middle).toHaveLength(3);
      expect(calm.bottom).toHaveLength(3);
    }
    expect(RIBBON_COLOURS.light.calm.top).toEqual(
      STRIPED_COLOURS.light.top
        .slice(0, 2)
        .map((colour) => mix(colour, "#FFFFFF", 0.5)),
    );
    expect(RIBBON_COLOURS.dark.calm.bottom).toEqual(
      STRIPED_COLOURS.dark.bottom
        .slice(0, 3)
        .map((colour) => mix(colour, "#0A0C0B", 0.45)),
    );
  });
});

describe("home strokes", () => {
  const light = ribbonStrokes("home", RIBBON_COLOURS.light);
  const dark = ribbonStrokes("home", RIBBON_COLOURS.dark);
  test("eleven bands and three hairlines", () => {
    expect(light).toHaveLength(14);
    expect(dark).toHaveLength(14);
  });
  test("bands are top, middle, bottom, widest first", () => {
    expect(widths(light).slice(0, 11)).toEqual([
      118, 74, 30, 196, 150, 96, 40, 170, 124, 76, 26,
    ]);
    expect(widths(dark)).toEqual(widths(light));
    expect(light.slice(0, 11).map((s) => s.d)).toEqual([
      ...Array(3).fill(RIBBON_PATHS.top),
      ...Array(4).fill(RIBBON_PATHS.middle),
      ...Array(4).fill(RIBBON_PATHS.bottom),
    ]);
    for (const band of [...light, ...dark].filter((s) => s.width > 2)) {
      expect(band.opacity).toBe(1);
      expect(band.dy).toBe(0);
    }
  });
  test("band colours in light and dark", () => {
    expect(colours(light).slice(0, 11)).toEqual([
      "#D3F1CC",
      "#94DB95",
      "#5CC474",
      "#F9D0C6",
      "#F28570",
      "#E9604F",
      "#F7A24E",
      "#FFF1B6",
      "#FBDD63",
      "#F4C734",
      "#FFE994",
    ]);
    expect(colours(dark).slice(0, 11)).toEqual([
      "#0F2B22",
      "#17493A",
      "#1F6B52",
      "#10301F",
      "#1B5A36",
      "#2A8A52",
      "#3FAE70",
      "#2E2A10",
      "#5A4E16",
      "#8A741C",
      "#B89A2A",
    ]);
  });
  test("hairlines come last: middle up 86, bottom up 72, top down 50", () => {
    const lines = light.slice(11);
    expect(lines.map((s) => s.d)).toEqual([
      RIBBON_PATHS.middle,
      RIBBON_PATHS.bottom,
      RIBBON_PATHS.top,
    ]);
    expect(lines.map((s) => s.dy)).toEqual([-86, -72, 50]);
    expect(widths(lines)).toEqual([2, 2, 2]);
    expect(HAIRLINE_WIDTH).toBe(2);
    expect(colours(lines)).toEqual(["#FFFFFF", "#FFFFFF", "#FFFFFF"]);
    expect(lines.map((s) => s.opacity)).toEqual([0.85, 0.85, 0.8]);
    const darkLines = dark.slice(11);
    expect(darkLines.map((s) => s.dy)).toEqual([-86, -72, 50]);
    expect(colours(darkLines)).toEqual(["#FFFFFF", "#FFFFFF", "#FFFFFF"]);
    expect(darkLines.map((s) => s.opacity)).toEqual([0.22, 0.22, 0.2]);
  });
});

describe("calm strokes", () => {
  const light = ribbonStrokes("calm", RIBBON_COLOURS.light);
  const dark = ribbonStrokes("calm", RIBBON_COLOURS.dark);
  test("eight bands", () => {
    expect(light).toHaveLength(8);
    expect(dark).toHaveLength(8);
    expect(widths(light)).toEqual([118, 58, 196, 130, 54, 170, 112, 48]);
    expect(widths(dark)).toEqual(widths(light));
    expect(widths(light)).toEqual([
      ...BAND_WIDTHS.calm.top,
      ...BAND_WIDTHS.calm.middle,
      ...BAND_WIDTHS.calm.bottom,
    ]);
    expect(light.map((s) => s.d)).toEqual([
      ...Array(2).fill(RIBBON_PATHS.top),
      ...Array(3).fill(RIBBON_PATHS.middle),
      ...Array(3).fill(RIBBON_PATHS.bottom),
    ]);
  });
  test("no hairlines", () => {
    for (const stroke of [...light, ...dark]) {
      expect(stroke.width).toBeGreaterThan(HAIRLINE_WIDTH);
      expect(stroke.color).not.toBe("#FFFFFF");
      expect(stroke.opacity).toBe(1);
      expect(stroke.dy).toBe(0);
    }
  });
  test("light colours are half-way to white", () => {
    expect(colours(light)).toEqual([
      "#E9F8E6",
      "#CAEDCA",
      "#FCE8E3",
      "#F9C2B8",
      "#F4B0A7",
      "#FFF8DB",
      "#FDEEB1",
      "#FAE39A",
    ]);
  });
  test("dark colours are 45% toward the dark canvas", () => {
    expect(colours(dark)).toEqual([
      "#0D1D18",
      "#112E25",
      "#0D2016",
      "#133723",
      "#1C5132",
      "#1E1D0E",
      "#363011",
      "#504514",
    ]);
  });
});

const SCHEMES: RibbonScheme[] = ["light", "dark"];
const VARIANTS: RibbonVariant[] = ["home", "calm"];
const KINDS: BackdropKind[] = ["sharp", "soft"];
const count = (text: string, part: string) => text.split(part).length - 1;

describe("the page background drawing", () => {
  test("is the design frame, drawn at 3x sharp and 1.5x soft", () => {
    expect(backdropSize("sharp")).toEqual({ width: 1170, height: 2532 });
    expect(backdropSize("soft")).toEqual({ width: 585, height: 1266 });
    const svg = backdropSvg("light", "home", "sharp");
    expect(svg).toContain('width="1170" height="2532" viewBox="0 0 390 844"');
  });

  test("has the canvas colour, every glow and every stroke of its theme", () => {
    for (const scheme of SCHEMES)
      for (const variant of VARIANTS) {
        const svg = backdropSvg(scheme, variant, "sharp");
        const strokes = ribbonStrokes(variant, RIBBON_COLOURS[scheme]);
        expect(svg).toContain(`fill="${PAGE[scheme].canvas}"`);
        expect(count(svg, "<ellipse ")).toBe(PAGE[scheme].glows.length);
        expect(count(svg, "<radialGradient ")).toBe(PAGE[scheme].glows.length);
        expect(count(svg, "<path ")).toBe(strokes.length);
        for (const stroke of strokes)
          expect(svg).toContain(
            `stroke="${stroke.color}" stroke-width="${stroke.width}"`,
          );
      }
  });

  test("glows are placed as percentages of the 390 x 844 frame", () => {
    // Light: the first glow is at 88% across and 2% down, 72% by 38% in size.
    const svg = backdropSvg("light", "home", "sharp");
    expect(svg).toContain('cx="343.2" cy="16.88" rx="280.8" ry="320.72"');
  });

  test("hairlines keep their move", () => {
    const svg = backdropSvg("light", "home", "sharp");
    expect(svg).toContain('transform="translate(0 -86)"');
    expect(svg).toContain('transform="translate(0 50)"');
    expect(backdropSvg("light", "calm", "sharp")).not.toContain("translate(");
  });

  test("only the calm ribbons are blurred in the sharp picture", () => {
    const blur = `<feGaussianBlur stdDeviation="${CALM_BLUR}"/>`;
    expect(backdropSvg("light", "home", "sharp")).not.toContain("<filter");
    const calm = backdropSvg("light", "calm", "sharp");
    expect(calm).toContain(blur);
    // The blur is on the ribbons, not on the glows or the canvas.
    expect(calm).toContain('<g filter="url(#calm)"><path ');
    expect(calm).toContain("<g><rect ");
  });

  test("the soft picture blurs and saturates everything", () => {
    for (const variant of VARIANTS) {
      const svg = backdropSvg("dark", variant, "soft");
      expect(svg).toContain(`<feGaussianBlur stdDeviation="${GLASS_BLUR}"/>`);
      expect(svg).toContain(
        `<feColorMatrix type="saturate" values="${GLASS_SATURATION}"/>`,
      );
      expect(svg).toContain('<g filter="url(#soft)"><rect ');
    }
  });

  test("is drawn past the frame on every side, so a blur has no rim", () => {
    const svg = backdropSvg("light", "calm", "soft");
    expect(svg).toContain('<rect x="-120" y="-120" width="630" height="1084"');
    expect(count(svg, 'x="-120" y="-120" width="630" height="1084"')).toBe(3);
  });
});

describe("the rendered background images", () => {
  // The PNG header holds the pixel size at bytes 16 to 23.
  const sizeOf = (name: string) => {
    const file = readFileSync(
      join(import.meta.dir, "../assets/backdrop", `${name}.png`),
    );
    return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  };

  test("there is one of the right size for each theme, version and kind", () => {
    for (const scheme of SCHEMES)
      for (const variant of VARIANTS)
        for (const kind of KINDS)
          expect(sizeOf(`${scheme}-${variant}-${kind}`)).toEqual(
            backdropSize(kind),
          );
  });
});
