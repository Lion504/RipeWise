import { expect, test } from "bun:test";
import {
  MIN_CARD_GAP,
  reviewPhotoSize,
  stepsLayout,
} from "../src/ui/reviewLayout";

const base = { width: 393, height: 818, topInset: 30, bottomSpace: 90 };

test("a shorter panel gives its height to the photo", () => {
  const tall = reviewPhotoSize({ ...base, panelHeight: 220 });
  const short = reviewPhotoSize({ ...base, panelHeight: 180 });
  expect(short - tall).toBe(40);
});

test("the photo stays between 180 and 342 and inside the width", () => {
  expect(reviewPhotoSize({ ...base, panelHeight: 2000 })).toBe(180);
  expect(reviewPhotoSize({ ...base, height: 3000, panelHeight: 100 })).toBe(
    342,
  );
  expect(
    reviewPhotoSize({ ...base, width: 300, height: 3000, panelHeight: 100 }),
  ).toBe(252);
});

test("on 393 x 818 the photo stays at 242 with the middle card", () => {
  const space = { ...base, panelHeight: 200 };
  expect(stepsLayout(space).size).toBe("middle");
  // The photo is sized from the compact panel; the card's extra is not taken
  // from it.
  expect(reviewPhotoSize(space)).toBe(242);
});

const screens = [
  { name: "393 x 818", width: 393, height: 818, topInset: 32, size: "middle" },
  { name: "360 x 640", width: 360, height: 640, topInset: 24, size: "compact" },
  { name: "412 x 1000", width: 412, height: 1000, topInset: 40, size: "roomy" },
] as const;

for (const { name, size, ...screen } of screens) {
  test(`${name}: ${size} card, at least 16 dp above Cancel`, () => {
    const space = { ...screen, bottomSpace: 84, panelHeight: 198 };
    const layout = stepsLayout(space);
    expect(layout.size).toBe(size);
    expect(layout.cardHeight).toBe(
      { compact: 96, middle: 116, roomy: 136 }[size],
    );
    expect(layout.gapToFooter).toBeGreaterThanOrEqual(MIN_CARD_GAP);
  });
}
