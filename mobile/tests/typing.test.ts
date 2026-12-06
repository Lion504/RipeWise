import { describe, expect, test } from "bun:test";
import { handoffDelay, typingPlan, visibleLines } from "../src/ui/typing";

describe("typing plan", () => {
  const long = "x".repeat(500);
  test("long lines are planned at 60 characters each", () => {
    const plan = typingPlan([long, long, long]);
    expect(plan.total).toBeLessThanOrEqual(1100 + 2 * 120 + 1);
  });
  test("hand-off with the 300 ms fallback stays within 2 s", () => {
    expect(handoffDelay([long, long, long], false) + 300).toBeLessThanOrEqual(
      2000,
    );
    expect(handoffDelay(["One banana found."], false) + 300).toBeLessThan(2000);
  });
  test("reduced motion is short", () => {
    expect(handoffDelay([long], true)).toBe(600);
  });
  test("typed text stops at the cap and completes by the plan total", () => {
    const lines = [long, "Closest stage: ripe."];
    const done = visibleLines(lines, typingPlan(lines).total + 1);
    expect(done[0]).toHaveLength(60);
    expect(done[1]).toBe("Closest stage: ripe.");
    expect(visibleLines(lines, 0)).toEqual(["", ""]);
  });
});
