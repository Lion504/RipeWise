import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOGO_MARK, logoMarkSvg } from "../src/ui/logoMark";

describe("the RipeWise mark", () => {
  const colours = { main: "#FFFFFF", pale: "#9CF0BC", paleOpacity: 0.5 };

  test("its bounds hold the ring with its stroke and the leaf", () => {
    const { ring, bounds: b } = LOGO_MARK;
    const reach = ring.r + ring.width / 2;
    expect(b.x).toBeLessThanOrEqual(ring.cx - reach);
    expect(b.x + b.width).toBeGreaterThanOrEqual(ring.cx + reach);
    expect(b.y + b.height).toBeGreaterThanOrEqual(ring.cy + reach);
    // The leaf starts at (24, 14), rises 8 and reaches 8 to the right.
    expect(LOGO_MARK.leaf.startsWith("M24 14")).toBe(true);
    expect(b.y).toBeLessThanOrEqual(14 - 8);
    expect(b.x + b.width).toBeGreaterThanOrEqual(24 + 8);
  });

  test("is drawn as a pale ring, a partial ring from the top and a leaf", () => {
    const svg = logoMarkSvg(150, colours);
    expect(svg).toContain('width="150" height="150" viewBox="6 4 36 38"');
    expect(svg.split("<circle ").length - 1).toBe(2);
    expect(svg).toContain('stroke="#9CF0BC" opacity="0.5"');
    expect(svg).toContain(
      'stroke="#FFFFFF" stroke-linecap="round" stroke-dasharray="48 100" transform="rotate(-90 24 27)"',
    );
    expect(svg).toContain(`<path d="${LOGO_MARK.leaf}" fill="#FFFFFF"/>`);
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

  test("the icon and both Android layers are 1024 px square", () => {
    for (const name of [
      "icon.png",
      "adaptive-background.png",
      "adaptive-foreground.png",
      "adaptive-monochrome.png",
      "splash-icon.png",
    ]) {
      const { width, height } = read(name);
      expect({ name, width, height }).toEqual({
        name,
        width: 1024,
        height: 1024,
      });
    }
  });

  test("the plate layer and the rounded icon are see-through around the edge", () => {
    expect(read("adaptive-foreground.png").alpha).toBe(true);
    expect(read("splash-icon.png").alpha).toBe(true);
    // The square icon and the ribbon layer fill their whole picture.
    expect(read("icon.png").alpha).toBe(false);
    expect(read("adaptive-background.png").alpha).toBe(false);
  });
});
