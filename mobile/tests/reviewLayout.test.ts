import { expect, test } from "bun:test";
import { reviewPhotoSize, stepsRoomy } from "../src/ui/reviewLayout";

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

test("the steps card is roomy unless the photo is already at its smallest", () => {
  const panelHeight = 200;
  expect(stepsRoomy({ ...base, panelHeight })).toBe(true);
  expect(stepsRoomy({ ...base, height: 640, panelHeight })).toBe(false);
});

test("on a 393 x 818 phone the photo stays at 242 with the roomy card", () => {
  const space = { ...base, panelHeight: 200 };
  expect(stepsRoomy(space)).toBe(true);
  // The photo is sized from the compact panel; the extra 40 is not taken
  // from it.
  expect(reviewPhotoSize(space)).toBe(242);
});
