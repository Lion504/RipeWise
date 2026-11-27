import { describe, expect, test } from "bun:test";
import { extractJson, runScan, type PassRequest } from "../src/onPhone/scan";
import { parseScan } from "../src/services";

function runner(answers: string[]) {
  const seen: PassRequest[] = [];
  const run = async (request: PassRequest) => {
    seen.push(request);
    return answers.shift() ?? "";
  };
  return { run, seen };
}

describe("on-phone scan", () => {
  test("names the fruit, then grades it with that fruit's add-on", async () => {
    const { run, seen } = runner(['{"produce":"apple"}', '{"stage":"mature"}']);
    const scan = await runScan(run, "file:///photo.jpg");
    expect(seen.map((r) => r.addon)).toEqual(["pass1", "apple"]);
    expect(scan).toMatchObject({
      status: "assessed",
      produce: "apple",
      ripeness: "ripe",
      selection_note: "The photo suggests a ripe apple.",
    });
    expect(scan.limitations).toHaveLength(3);
    expect(() => parseScan(JSON.parse(JSON.stringify(scan)))).not.toThrow();
  });

  test("retries once on an unparseable answer, then fails", async () => {
    const ok = runner(["not json", '{"produce":"banana"}', '{"stage":"ripe"}']);
    expect((await runScan(ok.run, "x")).produce).toBe("banana");
    const bad = runner(["nope", '{"produce":"pear"}']);
    expect(runScan(bad.run, "x")).rejects.toThrow();
  });

  test("none and unclear stop after pass 1", async () => {
    const none = await runScan(runner(['{"produce":"none"}']).run, "x");
    expect(none).toMatchObject({ status: "unsupported", produce: null });
    const unclear = await runScan(runner(['{"produce":"unclear"}']).run, "x");
    expect(unclear.status).toBe("unclear");
    expect(() => parseScan(JSON.parse(JSON.stringify(none)))).not.toThrow();
  });

  test("unclear stage keeps the fruit, and a different pick adds a note", async () => {
    const scan = await runScan(
      runner(['{"produce":"tomato"}', '{"stage":"unclear"}']).run,
      "x",
      { expectedProduce: "apple" },
    );
    expect(scan).toMatchObject({
      status: "unclear",
      produce: "tomato",
      ripeness: null,
    });
    expect(scan.limitations.at(-1)).toBe(
      "The photo looks like a tomato, not the apple you selected.",
    );
  });

  test("extractJson strips code fences and surrounding text", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('ok {"a":1} done')).toEqual({ a: 1 });
  });
});
