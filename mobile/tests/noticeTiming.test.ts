import { describe, expect, test } from "bun:test";
import { noticeDelayMs } from "../src/noticeTiming";

describe("noticeDelayMs", () => {
  test("three seconds normally, six with a screen reader", () => {
    expect(noticeDelayMs(false)).toBe(3000);
    expect(noticeDelayMs(true)).toBe(6000);
  });
});
