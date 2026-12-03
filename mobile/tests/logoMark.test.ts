import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  arcSegments,
  colourAt,
  LOGO_MARK,
  logoMarkSvg,
  ringPoint,
} from "../src/ui/logoMark";

describe("the RipeWise mark", () => {
  test("its bounds hold the ring with its stroke and the leaf", () => {
    const { ring, bounds: b } = LOGO_MARK;
    const reach = ring.r + ring.width / 2;
    expect(b.x).toBeLessThanOrEqual(ring.cx - reach);
    expect(b.x + b.width).toBeGreaterThanOrEqual(ring.cx + reach);
    expect(b.y + b.height).toBeGreaterThanOrEqual(ring.cy + reach);
    // The leaf starts at (24.4, 13.2), rises 8.9 and reaches 8.9 to the right.
    expect(LOGO_MARK.leaf.startsWith("M24.4 13.2")).toBe(true);
    expect(b.y).toBeLessThanOrEqual(13.2 - 8.9);
    expect(b.x + b.width).toBeGreaterThanOrEqual(24.4 + 8.9);
    expect(b.width).toBe(b.height);
  });

  test("the colour run blends smoothly between its stops", () => {
    const c = LOGO_MARK.colours;
    expect(colourAt(c, 0)).toBe(c[0]);
    expect(colourAt(c, 1)).toBe(c[c.length - 1]);
    expect(colourAt(c, 0.5)).toBe(c[2]);
    expect(colourAt(["#000000", "#FFFFFF"], 0.5)).toBe("#808080");
  });

  test("the arc is N segments from the top, clockwise, 250 degrees long", () => {
    const segs = arcSegments(72);
    expect(segs.length).toBe(72);
    expect(segs[0].from).toBe(0);
    expect(segs[segs.length - 1].to).toBeCloseTo(250, 6);
    expect(segs[0].colour).toBe(colourAt(LOGO_MARK.colours, 0.5 / 72));
    expect(segs[71].colour).toBe(colourAt(LOGO_MARK.colours, 71.5 / 72));
    // The first one is greener than the last.
    expect(segs[0].colour.startsWith("#4")).toBe(true);
    expect(segs[71].colour.startsWith("#E")).toBe(true);
    // 12 o'clock is straight above the centre; 90 degrees is to its right.
    const top = ringPoint(0);
    expect(top.x).toBeCloseTo(LOGO_MARK.ring.cx, 6);
    expect(top.y).toBeCloseTo(LOGO_MARK.ring.cy - LOGO_MARK.ring.r, 6);
    expect(ringPoint(90).x).toBeGreaterThan(LOGO_MARK.ring.cx);
    expect(segs[0].d.startsWith("M24.000 16.000A11 11 0 0 1")).toBe(true);
  });

  test("the SVG is a ghost ring, the arc and the leaf, on a transparent ground", () => {
    const svg = logoMarkSvg(150);
    const b = LOGO_MARK.bounds;
    expect(svg).toContain(
      `width="150" height="150" viewBox="${b.x} ${b.y} ${b.width} ${b.height}"`,
    );
    expect(svg).not.toContain("<rect");
    expect(svg).toContain('<g opacity="0.2">');
    expect(svg).toContain(`<path d="${LOGO_MARK.leaf}" fill="#267447"/>`);
    // 72 arc paths, 144 ghost paths, 1 leaf.
    expect(svg.split("<path ").length - 1).toBe(72 + 144 + 1);
    expect(svg).toContain(`stroke="${arcSegments(72)[0].colour}"`);
  });
});

describe("the mark variants", () => {
  test("dark keeps the arc colours, with a lighter leaf and stronger ghost ring", () => {
    const svg = logoMarkSvg(150, "dark");
    expect(svg).toContain('<g opacity="0.28">');
    expect(svg).toContain(`<path d="${LOGO_MARK.leaf}" fill="#5FCB8A"/>`);
    expect(svg).not.toContain("#267447");
    expect(svg).toContain(`stroke="${arcSegments(72)[0].colour}"`);
    expect(svg.split("<path ").length - 1).toBe(72 + 144 + 1);
  });

  test("mono is a single white colour", () => {
    const svg = logoMarkSvg(150, "mono");
    expect(svg).toContain('<g opacity="0.35">');
    expect(svg).toContain(`<path d="${LOGO_MARK.leaf}" fill="#FFFFFF"/>`);
    const colours = new Set(svg.match(/(?:stroke|fill)="(#[0-9A-Fa-f]{6})"/g));
    expect([...colours]).toEqual(
      expect.arrayContaining(['stroke="#FFFFFF"', 'fill="#FFFFFF"']),
    );
    expect(colours.size).toBe(2);
  });

  test("light is the default", () => {
    expect(logoMarkSvg(150)).toBe(logoMarkSvg(150, "light"));
  });
});

describe("the rendered icon files", () => {
  // The PNG header holds the pixel size at bytes 16 to 23 and the colour type
  // at byte 25 (6 is colour with alpha).
  const read = (name: string) => {
    const file = readFileSync(join(import.meta.dir, "../assets", name));
    return {
      width: file.readUInt32BE(16),
      height: file.readUInt32BE(20),
      alpha: file[25] === 6,
    };
  };

  test("the icon and the Android layers are 1024 px square", () => {
    for (const name of [
      "icon.png",
      "adaptive-foreground.png",
      "adaptive-monochrome.png",
    ]) {
      const { width, height } = read(name);
      expect({ name, width, height }).toEqual({
        name,
        width: 1024,
        height: 1024,
      });
    }
  });

  test("the favicon is 96 px and the in-app mark 512 px", () => {
    expect(read("favicon.png")).toMatchObject({ width: 96, height: 96 });
    expect(read("logo-mark.png")).toMatchObject({ width: 512, height: 512 });
    expect(read("logo-mark-dark.png")).toMatchObject({
      width: 512,
      height: 512,
    });
  });

  test("the mark layers are see-through and the white icon is not", () => {
    expect(read("adaptive-foreground.png").alpha).toBe(true);
    expect(read("logo-mark.png").alpha).toBe(true);
    expect(read("logo-mark-dark.png").alpha).toBe(true);
    expect(read("adaptive-monochrome.png").alpha).toBe(true);
    expect(read("icon.png").alpha).toBe(false);
  });

  test("the glass background layer is gone", () => {
    expect(
      existsSync(join(import.meta.dir, "../assets/adaptive-background.png")),
    ).toBe(false);
  });
});
