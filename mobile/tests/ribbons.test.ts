import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BAND_WIDTHS,
  CALM_BLUR,
  GLASS_BLUR,
  GLASS_SATURATION,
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
  test("the palette colours are the design values", () => {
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
  test("band colours are the first 2, 3 and 3 palette colours, mixed", () => {
    for (const scheme of ["light", "dark"] as const) {
      const calm = RIBBON_COLOURS[scheme];
      expect(calm.top).toHaveLength(2);
      expect(calm.middle).toHaveLength(3);
      expect(calm.bottom).toHaveLength(3);
    }
    expect(RIBBON_COLOURS.light.top).toEqual(
      STRIPED_COLOURS.light.top
        .slice(0, 2)
        .map((colour) => mix(colour, "#FFFFFF", 0.5)),
    );
    expect(RIBBON_COLOURS.dark.bottom).toEqual(
      STRIPED_COLOURS.dark.bottom
        .slice(0, 3)
        .map((colour) => mix(colour, "#0A0C0B", 0.45)),
    );
  });
});

describe("strokes", () => {
  const light = ribbonStrokes(RIBBON_COLOURS.light);
  const dark = ribbonStrokes(RIBBON_COLOURS.dark);
  test("eight bands", () => {
    expect(light).toHaveLength(8);
    expect(dark).toHaveLength(8);
    expect(widths(light)).toEqual([118, 58, 196, 130, 54, 170, 112, 48]);
    expect(widths(dark)).toEqual(widths(light));
    expect(widths(light)).toEqual([
      ...BAND_WIDTHS.top,
      ...BAND_WIDTHS.middle,
      ...BAND_WIDTHS.bottom,
    ]);
    expect(light.map((s) => s.d)).toEqual([
      ...Array(2).fill(RIBBON_PATHS.top),
      ...Array(3).fill(RIBBON_PATHS.middle),
      ...Array(3).fill(RIBBON_PATHS.bottom),
    ]);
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
const KINDS: BackdropKind[] = ["sharp", "soft"];
const count = (text: string, part: string) => text.split(part).length - 1;

describe("the page background drawing", () => {
  test("is the design frame, drawn at 3x sharp and 1.5x soft", () => {
    expect(backdropSize("sharp")).toEqual({ width: 1170, height: 2532 });
    expect(backdropSize("soft")).toEqual({ width: 585, height: 1266 });
    const svg = backdropSvg("light", "sharp");
    expect(svg).toContain('width="1170" height="2532" viewBox="0 0 390 844"');
  });

  test("has the canvas colour, every glow and every stroke of its theme", () => {
    for (const scheme of SCHEMES) {
      const svg = backdropSvg(scheme, "sharp");
      const strokes = ribbonStrokes(RIBBON_COLOURS[scheme]);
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
    const svg = backdropSvg("light", "sharp");
    expect(svg).toContain('cx="343.2" cy="16.88" rx="280.8" ry="320.72"');
  });

  test("the ribbons are blurred in the sharp picture, not the glows or canvas", () => {
    const calm = backdropSvg("light", "sharp");
    expect(calm).toContain(`<feGaussianBlur stdDeviation="${CALM_BLUR}"/>`);
    expect(calm).toContain('<g filter="url(#calm)"><path ');
    expect(calm).toContain("<g><rect ");
  });

  test("the soft picture blurs and saturates everything", () => {
    {
      const svg = backdropSvg("dark", "soft");
      expect(svg).toContain(`<feGaussianBlur stdDeviation="${GLASS_BLUR}"/>`);
      expect(svg).toContain(
        `<feColorMatrix type="saturate" values="${GLASS_SATURATION}"/>`,
      );
      expect(svg).toContain('<g filter="url(#soft)"><rect ');
    }
  });

  test("is drawn past the frame on every side, so a blur has no rim", () => {
    const svg = backdropSvg("light", "soft");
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

  test("there is one of the right size for each theme and kind", () => {
    for (const scheme of SCHEMES)
      for (const kind of KINDS)
        expect(sizeOf(`${scheme}-calm-${kind}`)).toEqual(backdropSize(kind));
  });
});
