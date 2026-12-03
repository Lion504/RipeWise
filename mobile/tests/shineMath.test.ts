import { describe, expect, test } from "bun:test";
import {
  SHINE_PERIOD_MS,
  SHINE_SWEEP_END,
  counterRange,
  shineGeometry,
} from "../src/ui/shineMath";

describe("shine geometry", () => {
  test("the band is about 28% of the label and starts and ends off it", () => {
    const g = shineGeometry(100);
    expect(g.windowWidth).toBe(28);
    expect(g.from).toBe(-28);
    expect(g.to).toBe(100);
  });
  test("the windows are centred and fade outwards", () => {
    const g = shineGeometry(100);
    expect(g.layers[0]?.width).toBe(g.windowWidth);
    for (const layer of g.layers) {
      expect(layer.offset * 2 + layer.width).toBeCloseTo(g.windowWidth);
    }
    const widths = g.layers.map((l) => l.width);
    expect([...widths].sort((a, b) => b - a)).toEqual(widths);
  });
  test("the lit text is moved back by exactly what its window moves", () => {
    const g = shineGeometry(120);
    for (const layer of g.layers) {
      const [a, b] = counterRange(g.from, g.to, layer.offset);
      expect(g.from + layer.offset + a).toBe(0);
      expect(g.to + layer.offset + b).toBe(0);
    }
  });
  test("the sweep takes 900 ms of a 3 s loop", () => {
    expect(SHINE_PERIOD_MS).toBe(3000);
    expect(SHINE_SWEEP_END).toBeCloseTo(0.3);
  });
  test("a label with no width still gives a usable band", () => {
    const g = shineGeometry(0);
    expect(g.windowWidth).toBeGreaterThan(0);
    expect(g.to).toBe(0);
  });
});
