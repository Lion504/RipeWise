import { describe, expect, test } from "bun:test";
import {
  CAMERA_GAP,
  FRAME_MAX_HEIGHT,
  FRAME_MAX_WIDTH,
  TITLE_HEIGHT,
  bananaBox,
  liveWindow,
  scanCardLayout,
} from "../src/ui/scanFrame";

// Heights of Home's block under the card.
const ONE_BUTTON = 56;
// Two buttons and a one-line notice, 12 apart.
const TWO_BUTTONS_AND_NOTICE = 56 + 12 + 56 + 12 + 18;
// The tab bar: a 68 capsule with 16 under it, plus the bottom inset.
const BAR = 84;
const HEADER = 64;
const CLEARANCE = 24;
const SHUTTER = 88;

/** Everything from the top of the window down to the end of `under`. */
function used(
  args: Parameters<typeof scanCardLayout>[0],
  under: "home" | "camera",
) {
  const card = scanCardLayout(args);
  const below =
    under === "home" ? card.lowerGap + args.lower : CAMERA_GAP + SHUTTER;
  return args.top + HEADER + TITLE_HEIGHT + card.gap + card.height + below;
}

describe("scanCardLayout", () => {
  test("is the board's card on the 390 x 844 design frame", () => {
    const args = { width: 390, height: 844, top: 0, bar: BAR, lower: 56 };
    expect(scanCardLayout(args)).toEqual({
      width: 342,
      height: 438,
      gap: 30,
      lowerGap: 30,
    });
    // The camera row ends exactly where the board's page ends.
    expect(used(args, "camera")).toBe(844 - BAR - CLEARANCE);
  });

  test("is never wider than 342 and keeps 24 at each side", () => {
    const at = (width: number) =>
      scanCardLayout({ width, height: 900, top: 0, bar: BAR, lower: 56 }).width;
    expect(at(393)).toBe(342);
    expect(at(1024)).toBe(FRAME_MAX_WIDTH);
    expect(at(360)).toBe(312);
    expect(at(320)).toBe(272);
  });

  test("is never taller than 438", () => {
    const card = scanCardLayout({
      width: 800,
      height: 1280,
      top: 24,
      bar: BAR,
      lower: 56,
    });
    expect(card.height).toBe(FRAME_MAX_HEIGHT);
    expect(card.gap).toBe(30);
    expect(card.lowerGap).toBe(30);
  });

  test("shrinks on the 393 x 818 phone", () => {
    const phone = { width: 393, height: 818, top: 0, bar: BAR };
    expect(scanCardLayout({ ...phone, lower: ONE_BUTTON })).toEqual({
      width: 342,
      height: 426,
      gap: 16,
      lowerGap: 30,
    });
    expect(scanCardLayout({ ...phone, lower: TWO_BUTTONS_AND_NOTICE })).toEqual(
      { width: 342, height: 358, gap: 16, lowerGap: 16 },
    );
    // A 32 status bar takes 32 off the card.
    expect(
      scanCardLayout({ ...phone, top: 32, lower: ONE_BUTTON }).height,
    ).toBe(394);
    expect(
      scanCardLayout({ ...phone, top: 32, lower: TWO_BUTTONS_AND_NOTICE })
        .height,
    ).toBe(326);
  });

  test("shrinks further on a 360 x 640 screen", () => {
    const small = { width: 360, height: 640, top: 0, bar: BAR };
    expect(scanCardLayout({ ...small, lower: ONE_BUTTON })).toEqual({
      width: 312,
      height: 248,
      gap: 16,
      lowerGap: 30,
    });
    expect(scanCardLayout({ ...small, lower: TWO_BUTTONS_AND_NOTICE })).toEqual(
      { width: 312, height: 180, gap: 16, lowerGap: 16 },
    );
  });

  test("Home's buttons and the camera row always end above the tab bar", () => {
    const screens = [
      { width: 393, height: 818, top: 0, bar: BAR },
      { width: 393, height: 818, top: 32, bar: BAR + 48 },
      { width: 360, height: 640, top: 0, bar: BAR },
      { width: 360, height: 640, top: 24, bar: BAR },
      { width: 412, height: 915, top: 40, bar: BAR + 24 },
      { width: 390, height: 844, top: 47, bar: BAR + 34 },
    ];
    for (const screen of screens)
      for (const lower of [0, ONE_BUTTON, 124, TWO_BUTTONS_AND_NOTICE]) {
        const args = { ...screen, lower };
        const limit = screen.height - screen.bar - CLEARANCE;
        expect(used(args, "home")).toBeLessThanOrEqual(limit);
        expect(used(args, "camera")).toBeLessThanOrEqual(limit);
      }
  });

  test("with one button under it, the camera opens on a card of the same size and place", () => {
    for (const lower of [0, 20, 56, 86]) {
      const screen = { width: 393, height: 818, top: 32, bar: BAR, lower };
      const home = scanCardLayout(screen);
      const camera = scanCardLayout({ ...screen, live: true });
      expect(camera.height).toBe(home.height);
      expect(camera.gap).toBe(home.gap);
      expect(camera.width).toBe(home.width);
    }
  });

  test("the camera card never moves and never shrinks; it grows where Home's block was taller", () => {
    const screens = [
      { width: 393, height: 818, top: 32, bar: BAR },
      { width: 360, height: 640, top: 24, bar: BAR },
      { width: 360, height: 640, top: 24, bar: BAR + 48 },
    ];
    for (const screen of screens)
      for (const lower of [56, 124, TWO_BUTTONS_AND_NOTICE, 168]) {
        const home = scanCardLayout({ ...screen, lower });
        const camera = scanCardLayout({ ...screen, lower, live: true });
        expect(camera.gap).toBe(home.gap);
        expect(camera.height).toBeGreaterThanOrEqual(home.height);
        // The card and the camera row still end above the tab bar.
        const room =
          screen.height -
          screen.top -
          HEADER -
          TITLE_HEIGHT -
          screen.bar -
          CLEARANCE;
        if (camera.height > 140)
          expect(
            camera.gap + camera.height + CAMERA_GAP + SHUTTER,
          ).toBeLessThanOrEqual(room);
      }
    // The case the review found: a small phone with the model card on Home.
    const small = { width: 360, height: 640, top: 24, bar: BAR, lower: 168 };
    const home = scanCardLayout(small);
    const camera = scanCardLayout({ ...small, live: true });
    expect(liveWindow(camera.width, camera.height).side).toBeGreaterThan(
      liveWindow(home.width, home.height).side,
    );
    expect(liveWindow(camera.width, camera.height).side).toBeGreaterThanOrEqual(
      200,
    );
  });

  test("a taller title block (large system fonts) takes its height from the card", () => {
    const screen = { width: 393, height: 818, top: 32, bar: BAR, lower: 56 };
    const usual = scanCardLayout(screen);
    const large = scanCardLayout({ ...screen, title: TITLE_HEIGHT + 40 });
    expect(large.height).toBe(usual.height - 40);
    // A title measured shorter than the least height changes nothing.
    expect(scanCardLayout({ ...screen, title: 60 })).toEqual(usual);
  });

  test("stops shrinking at 140, where the page scrolls instead", () => {
    const card = scanCardLayout({
      width: 360,
      height: 560,
      top: 24,
      bar: BAR + 48,
      lower: TWO_BUTTONS_AND_NOTICE,
    });
    expect(card.height).toBe(140);
    expect(card.gap).toBe(16);
    expect(card.lowerGap).toBe(16);
  });

  test("gives whole numbers for a measured height with a fraction", () => {
    const card = scanCardLayout({
      width: 392.73,
      height: 817.45,
      top: 31.6,
      bar: 84.36,
      lower: 56.4,
    });
    expect(Number.isInteger(card.height)).toBe(true);
    expect(Number.isInteger(card.gap)).toBe(true);
    expect(Number.isInteger(card.lowerGap)).toBe(true);
    expect(card.width).toBe(342);
  });
});

describe("liveWindow", () => {
  test("is the board's 318 square, 12 inside a 342 x 438 card", () => {
    expect(liveWindow(342, 438)).toEqual({
      side: 318,
      left: 12,
      top: 12,
      tips: true,
    });
  });

  test("stays full width while the tips fit under it", () => {
    // 12 above, the square, then the 60 strip for the tips.
    expect(liveWindow(342, 390).side).toBe(318);
    expect(liveWindow(342, 394)).toEqual({
      side: 318,
      left: 12,
      top: 12,
      tips: true,
    });
  });

  test("is a smaller, centred square on a shorter card", () => {
    expect(liveWindow(342, 326)).toEqual({
      side: 254,
      left: 44,
      top: 12,
      tips: true,
    });
  });

  test("drops the tips on a very short card to keep the square usable", () => {
    expect(liveWindow(312, 248)).toEqual({
      side: 224,
      left: 44,
      top: 12,
      tips: false,
    });
    expect(liveWindow(312, 180)).toEqual({
      side: 156,
      left: 78,
      top: 12,
      tips: false,
    });
  });

  test("never has a negative side", () => {
    expect(liveWindow(20, 10).side).toBe(0);
  });
});

describe("bananaBox", () => {
  test("is 74% of the card's width, where the board has it", () => {
    expect(bananaBox(342, 438)).toEqual({ size: 253, left: 44.5, top: 87 });
  });

  test("keeps its size on the phone's shorter card", () => {
    expect(bananaBox(342, 394).size).toBe(253);
  });

  test("shrinks and stays above the mode chip on a short card", () => {
    for (const height of [326, 248, 180, 140]) {
      const box = bananaBox(312, height);
      // The chip and the space under it take 56; 12 stay clear above it.
      expect(box.top + box.size).toBeLessThanOrEqual(height - 56 - 12);
      expect(box.top).toBeGreaterThanOrEqual(12);
      expect(box.size).toBeGreaterThan(0);
    }
  });
});
