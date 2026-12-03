import { describe, expect, test } from "bun:test";
import { modeIcon } from "../src/ui/modeIcon";
import { stepStates } from "../src/ui/stepStates";

describe("step states", () => {
  test("follow the phase index", () => {
    expect(stepStates(0, 3, "running")).toEqual(["current", "later", "later"]);
    expect(stepStates(1, 3, "running")).toEqual(["done", "current", "later"]);
    expect(stepStates(2, 3, "running")).toEqual(["done", "done", "current"]);
  });
  test("loading the model leaves every row later", () => {
    expect(stepStates(2, 3, "loading")).toEqual(["later", "later", "later"]);
  });
  test("a finished result marks every row done", () => {
    expect(stepStates(0, 3, "finished")).toEqual(["done", "done", "done"]);
  });
});

describe("mode icon", () => {
  test("on-device AI has the ai icon", () => {
    expect(modeIcon("phone", null)).toBe("ai");
    expect(modeIcon("phone", "laptop")).toBe("ai");
  });
  test("other modes keep their own icon", () => {
    expect(modeIcon("api", "laptop")).toBe("laptop");
    expect(modeIcon("preview", "leaf")).toBe("leaf");
    expect(modeIcon("api", null)).toBeNull();
  });
});
