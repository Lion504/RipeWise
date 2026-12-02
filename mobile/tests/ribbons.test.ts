import { describe, expect, test } from "bun:test";
import {
  BAND_WIDTHS,
  HAIRLINE_WIDTH,
  RIBBON_COLOURS,
  RIBBON_PATHS,
  STRIPED_COLOURS,
  mix,
  ribbonStrokes,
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
