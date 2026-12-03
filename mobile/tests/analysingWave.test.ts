import { describe, expect, test } from "bun:test";
import {
  BAND_SHARE,
  CHIPS,
  CHIP_POP_MS,
  GRID_STEP,
  LIT_RADIUS,
  POINT_RADIUS,
  WASH_ALPHA,
  WASH_STEPS,
  WAVE_PERIOD_MS,
  WAVE_TILT_DEG,
  gridAxis,
  gridPath,
  gridPoints,
  washLayers,
  waveGeometry,
} from "../src/ui/analysingWave";

/** The photo on the design board, and a smaller one. */
const BOARD = 318;
const SMALL = 290;

describe("gridAxis", () => {
  test("matches the board: 17 points from 15 to 303 on a 318 photo", () => {
    const axis = gridAxis(BOARD);
    expect(axis).toHaveLength(17);
    expect(axis[0]).toBe(15);
    expect(axis[16]).toBe(303);
  });
  test("points are one step apart", () => {
    for (const size of [SMALL, BOARD, 301.5]) {
      const axis = gridAxis(size);
      for (let i = 1; i < axis.length; i += 1) {
        expect(axis[i]! - axis[i - 1]!).toBeCloseTo(GRID_STEP, 6);
      }
    }
  });
  test("the grid is centred, with half a step to a full step at each edge", () => {
    for (let size = 120; size <= 400; size += 7) {
      const axis = gridAxis(size);
      const first = axis[0]!;
      const last = axis[axis.length - 1]!;
      expect(first).toBeCloseTo(size - last, 6);
      expect(first).toBeGreaterThanOrEqual(GRID_STEP / 2);
      expect(first).toBeLessThan(GRID_STEP);
    }
  });
  test("no points before the size is known", () => {
    expect(gridAxis(0)).toEqual([]);
    expect(gridAxis(-4)).toEqual([]);
    expect(gridAxis(Number.NaN)).toEqual([]);
  });
});

describe("gridPoints", () => {
  test("a 290 photo has 16 by 16 points, a 318 photo 17 by 17", () => {
    expect(gridPoints(SMALL, SMALL)).toHaveLength(256);
    expect(gridPoints(BOARD, BOARD)).toHaveLength(289);
  });
  test("goes row by row and keeps every lit point inside the photo", () => {
    const points = gridPoints(SMALL, SMALL);
    expect(points[0]).toEqual({ x: 10, y: 10 });
    expect(points[1]).toEqual({ x: 28, y: 10 });
    expect(points[16]).toEqual({ x: 10, y: 28 });
    for (const { x, y } of points) {
      expect(x - LIT_RADIUS).toBeGreaterThan(0);
      expect(y - LIT_RADIUS).toBeGreaterThan(0);
      expect(x + LIT_RADIUS).toBeLessThan(SMALL);
      expect(y + LIT_RADIUS).toBeLessThan(SMALL);
    }
  });
  test("follows a photo that is not square", () => {
    expect(gridPoints(318, 200)).toHaveLength(17 * 11);
  });
});

describe("gridPath", () => {
  test("is one path with a closed circle for every point", () => {
    const d = gridPath(SMALL, SMALL, POINT_RADIUS);
    expect(d.match(/M/g)).toHaveLength(256);
    expect(d.match(/z/g)).toHaveLength(256);
    expect(d.match(/a/g)).toHaveLength(512);
  });
  test("draws each circle as two half turns round its point", () => {
    const d = gridPath(GRID_STEP, GRID_STEP, LIT_RADIUS);
    expect(d).toBe("M6.4 9a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0z");
  });
  test("is empty before the size is known", () => {
    expect(gridPath(0, 0, POINT_RADIUS)).toBe("");
  });
});

describe("washLayers", () => {
  const band = 80;
  const layers = washLayers(band);
  test("is widest first and ends on the band itself", () => {
    expect(layers).toHaveLength(WASH_STEPS);
    expect(layers[0]!.width).toBe(band * 2);
    expect(layers[WASH_STEPS - 1]!.width).toBe(band);
    for (let i = 1; i < layers.length; i += 1) {
      expect(layers[i]!.width).toBeLessThan(layers[i - 1]!.width);
    }
  });
  test("stacks up to the design's wash over the band, in equal steps", () => {
    let seen = 0;
    layers.forEach((layer, i) => {
      expect(layer.alpha).toBeGreaterThan(0);
      seen = 1 - (1 - seen) * (1 - layer.alpha);
      expect(seen).toBeCloseTo((WASH_ALPHA * (i + 1)) / WASH_STEPS, 9);
    });
    expect(seen).toBeCloseTo(0.22, 9);
  });
});

describe("waveGeometry", () => {
  const tilt = (WAVE_TILT_DEG * Math.PI) / 180;
  /** How far a point is from the photo's centre along the sweep. */
  const across = (x: number, y: number, width: number, height: number) =>
    (x - width / 2) * Math.cos(tilt) + (y - height / 2) * Math.sin(tilt);
  /** The same, along the band. */
  const along = (x: number, y: number, width: number, height: number) =>
    -(x - width / 2) * Math.sin(tilt) + (y - height / 2) * Math.cos(tilt);
  const sizes: [number, number][] = [
    [BOARD, BOARD],
    [SMALL, SMALL],
    [318, 200],
    [200, 318],
  ];
  const corners = (width: number, height: number): [number, number][] => [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ];

  test("the band is a quarter of the photo's width, the wash twice that", () => {
    const wave = waveGeometry(BOARD, BOARD);
    expect(wave.band).toBe(Math.round(BOARD * BAND_SHARE));
    expect(wave.band).toBe(80);
    expect(wave.wash).toBe(160);
  });
  test("the sweep starts and ends with the wash outside the photo", () => {
    for (const [width, height] of sizes) {
      const wave = waveGeometry(width, height);
      expect(wave.from).toBe(-wave.to);
      for (const [x, y] of corners(width, height)) {
        const at = across(x, y, width, height);
        expect(wave.from + wave.wash / 2).toBeLessThanOrEqual(at);
        expect(wave.to - wave.wash / 2).toBeGreaterThanOrEqual(at);
      }
    }
  });
  test("the band wastes no more than a dp of travel outside the photo", () => {
    for (const [width, height] of sizes) {
      const wave = waveGeometry(width, height);
      const reach = Math.max(
        ...corners(width, height).map(([x, y]) => across(x, y, width, height)),
      );
      expect(wave.to - wave.wash / 2 - reach).toBeLessThan(1);
    }
  });
  test("the band is long enough to cross the whole photo", () => {
    for (const [width, height] of sizes) {
      const wave = waveGeometry(width, height);
      for (const [x, y] of corners(width, height)) {
        expect(Math.abs(along(x, y, width, height))).toBeLessThanOrEqual(
          wave.side / 2,
        );
      }
      // The upright grid is placed inside the same square.
      expect(wave.side).toBeGreaterThanOrEqual(Math.max(width, height));
    }
  });
  test("the band is in the middle of the photo half way through", () => {
    const wave = waveGeometry(BOARD, BOARD);
    expect(wave.from + (wave.to - wave.from) * 0.5).toBe(0);
  });
});

describe("timings", () => {
  test("one sweep takes 2.6 s", () => {
    expect(WAVE_PERIOD_MS).toBe(2600);
  });
  test("the chips pop in at 0.6 s, 2.0 s and 3.4 s, in this order", () => {
    expect(CHIPS.map((chip) => chip.label)).toEqual([
      "Colour",
      "Surface",
      "Shape",
    ]);
    expect(CHIPS.map((chip) => chip.at)).toEqual([600, 2000, 3400]);
  });
  test("a chip has finished popping before the next one starts", () => {
    for (let i = 1; i < CHIPS.length; i += 1) {
      expect(CHIPS[i - 1]!.at + CHIP_POP_MS).toBeLessThan(CHIPS[i]!.at);
    }
  });
});
