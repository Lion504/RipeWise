import { expect, test } from "bun:test";
import { isCacheFile } from "../src/tempPhoto";

const cache = "file:///data/user/0/fi.ripewise.mobile/cache/";
test("only files inside the cache folder count as temporary", () => {
  expect(isCacheFile(`${cache}Camera/abc.jpg`, cache)).toBe(true);
  expect(
    isCacheFile(`${cache}ImageManipulator/x.jpg`, cache.slice(0, -1)),
  ).toBe(true);
  expect(
    isCacheFile(
      "file:///data/user/0/fi.ripewise.mobile/files/scan-photos/a.jpg",
      cache,
    ),
  ).toBe(false);
  expect(isCacheFile(`${cache}../files/a.jpg`, cache)).toBe(false);
});
