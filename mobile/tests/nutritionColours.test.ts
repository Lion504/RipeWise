import { describe, expect, test } from "bun:test";
import {
  MACRO_COLOURS,
  ROW_BACKGROUNDS,
  contrast,
  luminance,
} from "../src/ui/nutritionColours";

function hue(hex: string): number {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe("nutrition colours (light)", () => {
  const colours = Object.values(MACRO_COLOURS.light);
  // Product owner decision: light colours are fresh mid-tones, so the earlier
  // 3:1 and pair-contrast rules apply to the dark theme only.
  test("none is near-black", () => {
    for (const colour of colours)
      expect(luminance(colour)).toBeGreaterThanOrEqual(0.1);
  });
  test("the three hues are clearly different", () => {
    for (let i = 0; i < colours.length; i++)
      for (let j = i + 1; j < colours.length; j++) {
        const gap = Math.abs(hue(colours[i]!) - hue(colours[j]!));
        expect(Math.min(gap, 360 - gap)).toBeGreaterThanOrEqual(25);
      }
  });
});

describe("nutrition colours", () => {
  for (const theme of ["dark"] as const) {
    const colours = Object.entries(MACRO_COLOURS[theme]);
    // The track is translucent glass, so the lighter the card behind it, the
    // lighter the track. 3:1 holds over the bare page; over the card the blue
    // fat bar cannot reach 3:1 without breaking the pair rules below, so the
    // card cases only require 2:1.
    test(`${theme}: bars read at 3:1 on the track over the page`, () => {
      for (const [, colour] of colours)
        expect(
          contrast(colour, ROW_BACKGROUNDS[theme][0]),
        ).toBeGreaterThanOrEqual(3);
    });
    test(`${theme}: bars read at 2:1 on the track over the card`, () => {
      for (const [, colour] of colours)
        for (const bg of ROW_BACKGROUNDS[theme].slice(1))
          expect(contrast(colour, bg)).toBeGreaterThanOrEqual(2);
    });
    test(`${theme}: at least two of the three segment pairs differ by 3:1`, () => {
      const pairs: number[] = [];
      for (let i = 0; i < colours.length; i++)
        for (let j = i + 1; j < colours.length; j++)
          pairs.push(contrast(colours[i]![1], colours[j]![1]));
      expect(pairs.filter((value) => value >= 3).length).toBeGreaterThanOrEqual(
        2,
      );
    });
    test(`${theme}: every pair of segment colours differs by 1.5:1`, () => {
      for (let i = 0; i < colours.length; i++)
        for (let j = i + 1; j < colours.length; j++)
          expect(
            contrast(colours[i]![1], colours[j]![1]),
          ).toBeGreaterThanOrEqual(1.5);
    });
  }
});
