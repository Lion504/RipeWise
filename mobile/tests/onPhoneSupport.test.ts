import { expect, test } from "bun:test";
import { checkSupport } from "../src/onPhone/support";

const GB = 1024 ** 3;
const ok = { os: "android", cpuArchitectures: ["arm64-v8a", "armeabi-v7a"] };

test("the test phone (arm64, 6 GB) is supported", () => {
  expect(checkSupport({ ...ok, totalMemory: 5.6 * GB })).toEqual({
    supported: true,
  });
});
test("a 3 GB phone that reports 2.9 GiB still passes, a 2 GB phone does not", () => {
  expect(checkSupport({ ...ok, totalMemory: 2.9 * GB }).supported).toBe(true);
  expect(checkSupport({ ...ok, totalMemory: 1.9 * GB }).supported).toBe(false);
});
test("32-bit only, unknown memory and other systems are refused", () => {
  const low = checkSupport({
    os: "android",
    cpuArchitectures: ["armeabi-v7a"],
    totalMemory: 6 * GB,
  });
  expect(low.supported).toBe(false);
  expect(checkSupport({ ...ok, totalMemory: null }).supported).toBe(false);
  expect(
    checkSupport({ ...ok, os: "ios", totalMemory: 6 * GB }).supported,
  ).toBe(false);
});
