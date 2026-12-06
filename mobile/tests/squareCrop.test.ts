import { describe, expect, test } from "bun:test";
import { squareCropRect } from "../src/ui/squareCrop";

describe("squareCropRect", () => {
  test("centres a portrait photo", () => {
    expect(squareCropRect(3000, 4000)).toEqual({
      originX: 0,
      originY: 500,
      side: 3000,
      outputSide: 1024,
    });
  });
  test("centres a landscape photo", () => {
    expect(squareCropRect(4000, 3000)).toEqual({
      originX: 500,
      originY: 0,
      side: 3000,
      outputSide: 1024,
    });
  });
  test("does not upscale small photos", () => {
    expect(squareCropRect(600, 800)?.outputSide).toBe(600);
  });
  test("a square photo is not cut", () => {
    const rect = squareCropRect(1000, 1000);
    expect(rect?.originX).toBe(0);
    expect(rect?.originY).toBe(0);
  });
  test("swaps axes for rotated EXIF orientations", () => {
    expect(squareCropRect(4000, 3000, 1024, 6)).toEqual({
      originX: 500,
      originY: 0,
      side: 3000,
      outputSide: 1024,
    });
  });
  test("rejects empty sizes", () => {
    expect(squareCropRect(0, 100)).toBeNull();
  });
});
