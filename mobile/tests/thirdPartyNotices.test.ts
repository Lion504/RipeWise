import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { THIRD_PARTY_NOTICES } from "../src/thirdPartyNotices";

test("the bundled licence texts match THIRD_PARTY_NOTICES.md (run `bun run notices`)", () => {
  const md = readFileSync(
    join(import.meta.dir, "../../THIRD_PARTY_NOTICES.md"),
    "utf8",
  );
  expect(THIRD_PARTY_NOTICES).toBe(md);
});

test("every CC BY dataset keeps its DOI or URL in the bundled texts", () => {
  for (const id of [
    "10.17632/ptfscwtnyz.2",
    "10.17632/h6n5srjjyw.1",
    "10.17632/7vb4djkbrc.1",
    "10.17632/gfcmdbvw65.4",
    "10.5281/zenodo.20176021",
    "huggingface.co/datasets/ParsaVictor/tomato-ripeness-detection",
  ]) {
    expect(THIRD_PARTY_NOTICES).toContain(id);
  }
});
