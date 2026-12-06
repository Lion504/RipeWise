import { describe, expect, test } from "bun:test";
import { compareScans, produceName } from "../src/compare";
import type { Scan } from "../src/types";
import { scanFixture } from "./fixtures";

const scan = (changes: Partial<Scan>): Scan => ({
  ...scanFixture(),
  ...changes,
});

describe("compareScans", () => {
  test("orders scans oldest first, whatever order they are picked in", () => {
    const early = scan({ id: "a", created_at: "2026-11-07T10:00:00.000Z" });
    const late = scan({ id: "b", created_at: "2026-11-14T10:00:00.000Z" });
    const result = compareScans(late, early);
    expect(result.older.id).toBe("a");
    expect(result.newer.id).toBe("b");
  });

  test("describes a ripeness change in stages, like the backend tool", () => {
    const result = compareScans(
      scan({ ripeness: "turning", created_at: "2026-11-07T10:00:00.000Z" }),
      scan({ ripeness: "ripe", created_at: "2026-11-14T10:00:00.000Z" }),
    );
    expect(result.ripeness).toBe("The newer scan is 1 stage riper.");
    expect(result.condition).toBe(
      "Both scans have the same visible condition.",
    );
  });

  test("describes a less damaged newer scan", () => {
    const result = compareScans(
      scan({
        visible_condition: "major_defects",
        created_at: "2026-11-07T10:00:00.000Z",
      }),
      scan({
        visible_condition: "no_obvious_defects",
        created_at: "2026-11-14T10:00:00.000Z",
      }),
    );
    expect(result.condition).toBe(
      "The newer scan is 2 stages less visibly damaged.",
    );
  });

  test("does not invent a comparison when a label is missing", () => {
    const result = compareScans(
      scan({
        status: "unclear",
        ripeness: null,
        visible_condition: null,
        created_at: "2026-11-07T10:00:00.000Z",
      }),
      scan({ created_at: "2026-11-14T10:00:00.000Z" }),
    );
    expect(result.ripeness).toBe(
      "Ripeness cannot be compared: the older scan has no ripeness label.",
    );
  });

  test("counts ripeness steps within the fruit's own stages", () => {
    const run = (
      produce: Scan["produce"],
      a: Scan["ripeness"],
      b: Scan["ripeness"],
    ) =>
      compareScans(
        scan({ produce, ripeness: a, created_at: "2026-11-07T10:00:00.000Z" }),
        scan({ produce, ripeness: b, created_at: "2026-11-14T10:00:00.000Z" }),
      ).ripeness;
    expect(run("tomato", "unripe", "ripe")).toBe(
      "The newer scan is 1 stage riper.",
    );
    expect(run("apple", "unripe", "ripe")).toBe(
      "The newer scan is 2 stages riper.",
    );
    expect(run("banana", "unripe", "overripe")).toBe(
      "The newer scan is 3 stages riper.",
    );
  });

  test("does not count ripeness stages across different fruits", () => {
    const result = compareScans(
      scan({ produce: "tomato", ripeness: "unripe" }),
      scan({ produce: "banana", ripeness: "ripe" }),
    );
    expect(result.ripeness).toBe(
      "Ripeness is not compared across different fruits.",
    );
  });

  test("says condition was not checked when a scan has no condition", () => {
    const result = compareScans(
      scan({ visible_condition: null }),
      scan({ visible_condition: null }),
    );
    expect(result.condition).toBe("Condition was not checked in both scans.");
  });

  test("flags scans of different fruits", () => {
    const result = compareScans(
      scan({ produce: "banana" }),
      scan({ produce: "apple" }),
    );
    expect(result.sameProduce).toBe(false);
    expect(result.produce).toBeNull();
  });

  test("names produce for display", () => {
    expect(produceName("tomato")).toBe("Tomato");
    expect(produceName(null)).toBe("Item");
  });
});
