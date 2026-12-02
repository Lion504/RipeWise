import { describe, expect, test } from "bun:test";
import {
  BAND_WIDTHS,
  GLASS_SATURATION,
  HAIRLINE_WIDTH,
  RIBBON_COLOURS,
  RIBBON_PATHS,
  SOFT_STEPS,
  STRIPED_COLOURS,
  frostedStrokes,
  mix,
  paintedPlacement,
  ribbonPoints,
  ribbonStrokes,
  saturate,
  softStrokes,
  strokesNear,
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

describe("painted copy placement", () => {
  const design = { x: 0, y: 0, width: 390, height: 844 };
  test("on the design frame the box is drawn 1:1, moved by the piece", () => {
    const place = paintedPlacement(design, {
      x: 20,
      y: 740,
      width: 350,
      height: 68,
    });
    expect(place.scale).toBe(1);
    expect(place.x).toBe(-20);
    expect(place.y).toBe(-740);
    expect(place.area).toEqual({ x: 20, y: 740, width: 350, height: 68 });
    expect(place.glowScaleX).toBeCloseTo(3.9);
    expect(place.glowScaleY).toBeCloseTo(8.44);
    expect(place.glowX).toBe(-20);
    expect(place.glowY).toBe(-740);
  });
  test("a taller screen scales by height and centres the box sideways", () => {
    const frame = { x: 0, y: 0, width: 412, height: 915 };
    const piece = { x: 356, y: 48, width: 40, height: 40 };
    const place = paintedPlacement(frame, piece);
    const scale = 915 / 844;
    expect(place.scale).toBeCloseTo(scale);
    // Like xMidYMid slice: the box is wider than the screen, cut on both sides.
    const left = (412 - 390 * scale) / 2;
    expect(left).toBeLessThan(0);
    expect(place.x).toBeCloseTo(left - 356);
    expect(place.y).toBeCloseTo(-48);
    expect(place.area.x).toBeCloseTo((356 - left) / scale);
    expect(place.area.y).toBeCloseTo(48 / scale);
    expect(place.area.width).toBeCloseTo(40 / scale);
  });
  test("a wider screen scales by width and centres the box up and down", () => {
    const place = paintedPlacement(
      { x: 0, y: 0, width: 780, height: 844 },
      { x: 0, y: 0, width: 100, height: 50 },
    );
    expect(place.scale).toBe(2);
    expect(place.x).toBe(0);
    expect(place.y).toBe((844 - 844 * 2) / 2);
  });
  test("a box point lands on the same window point as in the background", () => {
    const frame = { x: 0, y: 32, width: 360, height: 760 };
    const piece = { x: 24, y: 610, width: 312, height: 56 };
    const place = paintedPlacement(frame, piece);
    const scale = Math.max(360 / 390, 760 / 844);
    for (const [bx, by] of [
      [0, 0],
      [232, 294],
      [390, 844],
    ] as const) {
      // Where the background draws the point, in window coordinates.
      const windowX = 0 + (360 - 390 * scale) / 2 + bx * scale;
      const windowY = 32 + (760 - 844 * scale) / 2 + by * scale;
      expect(piece.x + place.x + bx * place.scale).toBeCloseTo(windowX);
      expect(piece.y + place.y + by * place.scale).toBeCloseTo(windowY);
    }
    // The same for a corner of the stretched glow box.
    expect(piece.x + place.glowX + 100 * place.glowScaleX).toBeCloseTo(360);
    expect(piece.y + place.glowY + 100 * place.glowScaleY).toBeCloseTo(792);
  });
});

describe("ribbon path points", () => {
  test("start, joint and end are the points written in the path", () => {
    const points = ribbonPoints(RIBBON_PATHS.top, 8);
    expect(points).toHaveLength(17);
    expect(points[0]).toEqual({ x: 480, y: 96 });
    expect(points[8]?.x).toBeCloseTo(232);
    expect(points[8]?.y).toBeCloseTo(294);
    expect(points[16]?.x).toBeCloseTo(-90);
    expect(points[16]?.y).toBeCloseTo(388);
  });
  test("the S curve leaves the joint in the direction the C curve arrived", () => {
    const points = ribbonPoints(RIBBON_PATHS.middle, 200);
    const before = points[199];
    const joint = points[200];
    const after = points[201];
    if (!before || !joint || !after) throw new Error("missing points");
    const slopeIn = (joint.y - before.y) / (joint.x - before.x);
    const slopeOut = (after.y - joint.y) / (after.x - joint.x);
    expect(slopeOut).toBeCloseTo(slopeIn, 1);
  });
});

describe("strokes near a glass piece", () => {
  const home = ribbonStrokes("home", RIBBON_COLOURS.light);
  test("a header button at the top right only meets the top ribbon", () => {
    const near = strokesNear(home, { x: 330, y: 60, width: 40, height: 40 });
    expect(near.length).toBeGreaterThan(0);
    for (const stroke of near) expect(stroke.d).toBe(RIBBON_PATHS.top);
  });
  test("the tab bar at the bottom only meets the bottom ribbon", () => {
    const near = strokesNear(home, { x: 20, y: 750, width: 350, height: 68 });
    // Its four bands and its hairline (the bottom path moved up 72).
    expect(near.map((s) => s.width)).toEqual([170, 124, 76, 26, 2]);
    for (const stroke of near) expect(stroke.d).toBe(RIBBON_PATHS.bottom);
  });
  test("an empty corner meets nothing, a larger reach brings bands in", () => {
    const corner = { x: 0, y: 0, width: 60, height: 60 };
    expect(strokesNear(home, corner)).toEqual([]);
    expect(strokesNear(home, corner, 400).length).toBeGreaterThan(0);
  });
  test("a moved hairline is tested where it is drawn", () => {
    // The top hairline is the top path moved down 50; at x = 232 it is at 344.
    const spot = { x: 222, y: 340, width: 20, height: 8 };
    const lines = strokesNear(home, spot).filter((s) => s.width === 2);
    expect(lines.map((s) => s.dy)).toEqual([50]);
  });
});

describe("soft strokes", () => {
  const band: RibbonStroke = {
    d: RIBBON_PATHS.middle,
    width: 196,
    color: "#F9D0C6",
    opacity: 1,
    dy: 0,
  };
  // Strokes lie on top of each other: this is how much they cover together.
  const covered = (strokes: RibbonStroke[]) =>
    1 - strokes.reduce((clear, s) => clear * (1 - s.opacity), 1);
  test("no blur keeps the strokes", () => {
    expect(softStrokes([band], 0)).toEqual([band]);
  });
  test("one step keeps the width: a blurred edge is half strength there", () => {
    const [only, ...rest] = softStrokes([band], 12, 1);
    expect(rest).toEqual([]);
    expect(only?.width).toBeCloseTo(196, 1);
    expect(only?.opacity).toBe(1);
  });
  test("a wide band becomes ten strokes, widest and faintest first", () => {
    const soft = softStrokes([band], 12);
    expect(soft).toHaveLength(SOFT_STEPS);
    for (let i = 1; i < soft.length; i += 1) {
      expect(soft[i]?.width).toBeLessThan(soft[i - 1]?.width ?? 0);
      expect(soft[i]?.opacity).toBeGreaterThan(soft[i - 1]?.opacity ?? 1);
    }
    expect(soft[0]?.width).toBeGreaterThan(196);
    expect(soft[0]?.width).toBeLessThan(196 + 6 * 12);
    expect(soft[9]?.width).toBeLessThan(196);
    expect(soft[9]?.width).toBeGreaterThan(196 - 6 * 12);
    expect(soft[0]?.opacity).toBeCloseTo(0.1, 2);
    expect(soft[9]?.opacity).toBe(1);
    expect(covered(soft)).toBe(1);
    for (const stroke of soft) {
      expect(stroke.d).toBe(band.d);
      expect(stroke.color).toBe(band.color);
    }
  });
  test("the soft edge is symmetric around the sharp edge", () => {
    const soft = softStrokes([band], 12);
    // Levels 5% and 95%, 15% and 85%, ... sit equally far from the edge.
    for (let i = 0; i < 5; i += 1) {
      const outside = (soft[i]?.width ?? 0) - 196;
      const inside = 196 - (soft[9 - i]?.width ?? 0);
      expect(outside).toBeCloseTo(inside, 0);
    }
  });
  test("a stronger blur spreads the edge further", () => {
    const narrow = softStrokes([band], 6);
    const wide = softStrokes([band], 12);
    expect(wide[0]?.width).toBeGreaterThan(narrow[0]?.width ?? 0);
    expect(wide[9]?.width).toBeLessThan(narrow[9]?.width ?? 0);
  });
  test("a hairline washes out to one faint stroke, or to nothing", () => {
    const line: RibbonStroke = { ...band, width: 2, opacity: 0.85 };
    const soft = softStrokes([line], 12);
    expect(soft).toHaveLength(1);
    expect(soft[0]?.width).toBeGreaterThan(2);
    expect(soft[0]?.opacity).toBeLessThan(0.08);
    expect(softStrokes([{ ...line, opacity: 0.22 }], 12)).toEqual([]);
  });
  test("a thin band keeps its share of strength", () => {
    const thin: RibbonStroke = { ...band, width: 26 };
    const soft = softStrokes([thin], 12);
    // 26 wide under a blur of 12: the middle reaches about 72%.
    expect(soft).toHaveLength(7);
    expect(covered(soft)).toBeCloseTo(0.72, 2);
  });
});

describe("saturate", () => {
  test("amount 1 keeps the colour and grey stays grey", () => {
    expect(saturate("#5CC474", 1)).toBe("#5CC474");
    expect(saturate("#808080", 1.5)).toBe("#808080");
    expect(saturate("#F5F9F3", 0)).toBe("#F8F8F8");
  });
  test("a larger amount moves channels apart and stays in range", () => {
    expect(saturate("#F28570", GLASS_SATURATION)).toBe("#FF826A");
    expect(saturate("#FF0000", 2)).toBe("#FF0000");
  });
});

describe("frosted strokes", () => {
  test("only bands near the piece, softened and more saturated", () => {
    const home = ribbonStrokes("home", RIBBON_COLOURS.light);
    const tabBar = { x: 20, y: 750, width: 350, height: 68 };
    const frosted = frostedStrokes(home, tabBar, 12);
    expect(frosted.length).toBeGreaterThan(SOFT_STEPS);
    expect(frosted.length).toBeLessThan(home.length * SOFT_STEPS);
    const colours = new Set(frosted.map((s) => s.color));
    expect(colours.has(saturate("#FBDD63", GLASS_SATURATION))).toBe(true);
    // The top ribbon is far away from the tab bar.
    expect(colours.has(saturate("#5CC474", GLASS_SATURATION))).toBe(false);
  });
});
