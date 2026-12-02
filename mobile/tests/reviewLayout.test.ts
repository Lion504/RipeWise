import { expect, test } from "bun:test";
import { reviewPhotoSize } from "../src/ui/reviewLayout";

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
