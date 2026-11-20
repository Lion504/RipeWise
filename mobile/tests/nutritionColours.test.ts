import { describe, expect, test } from "bun:test";
import {
  MACRO_COLOURS,
  PANEL_STOPS,
  ROW_BACKGROUNDS,
  contrast,
} from "../src/ui/nutritionColours";

describe("nutrition colours", () => {
  for (const theme of ["light", "dark"] as const) {
    const colours = Object.entries(MACRO_COLOURS[theme]);
    test(`${theme}: ring and bars read at 3:1 against their backgrounds`, () => {
      for (const [, colour] of colours) {
        for (const bg of [...PANEL_STOPS[theme], ...ROW_BACKGROUNDS[theme]])
          expect(contrast(colour, bg)).toBeGreaterThanOrEqual(3);
      }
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
