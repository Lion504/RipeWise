import { describe, expect, test } from "bun:test";
import { extractJson, runScan, type PassRequest } from "../src/onPhone/scan";
import { parseScan } from "../src/services";
import { createEngine } from "../src/onPhone/engine";
import { createOnPhoneScanner } from "../src/onPhone";
import {
  PASS1_PROMPT,
  STAGE_ENUM,
  STAGE_TO_RIPENESS,
  stagePrompt,
} from "../src/onPhone/prompts";
import { readFileSync } from "node:fs";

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
    expect(scan.inference.model).toBe(
      "qwen3.5-0.8b + ripeness add-ons (release e147494)",
    );
    expect(() => parseScan(JSON.parse(JSON.stringify(scan)))).not.toThrow();
  });

  test("retries once on an unparseable answer, then fails", async () => {
    const ok = runner(["not json", '{"produce":"banana"}', '{"stage":"ripe"}']);
    expect((await runScan(ok.run, "x")).produce).toBe("banana");
    const bad = runner(["nope", '{"produce":"pear"}']);
    await expect(runScan(bad.run, "x")).rejects.toThrow();
    expect(bad.seen).toHaveLength(2);
    const stage = runner([
      '{"produce":"tomato"}',
      "garbage",
      '{"stage":"maybe"}',
    ]);
    await expect(runScan(stage.run, "x")).rejects.toThrow();
    expect(stage.seen.map((r) => r.addon)).toEqual([
      "pass1",
      "tomato",
      "tomato",
    ]);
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

describe("prompts match the backend", () => {
  const source = readFileSync(
    new URL("../../backend/app/services/addon_prompts.py", import.meta.url),
    "utf8",
  );
  // The published release names no project in the two opening lines.
  const release = (text: string) =>
    text.replace("the RipeWise produce", "a produce");
  test("pass 1 prompt", () => {
    const m = source.match(/PASS1_PROMPT = """([\s\S]*?)"""/)!;
    expect(PASS1_PROMPT).toBe(release(m[1]!));
  });
  test("stage prompts, stage lists and mapping", () => {
    const m = source.match(/def stage_prompt[\s\S]*?return f"""([\s\S]*?)"""/)!;
    for (const fruit of ["banana", "apple", "tomato"] as const) {
      const answers = STAGE_ENUM[fruit].map((x) => `"${x}"`).join(" | ");
      const expected = m[1]!
        .replace("{fruit}", fruit)
        .replace("{STAGE_DESC[fruit]}", stagePrompt(fruit).split("\n")[1]!)
        .replace("{answers}", answers)
        .replace('{{"stage"', '{"stage"')
        .replace("}}", "}");
      expect(stagePrompt(fruit)).toBe(release(expected));
    }
    expect(Object.keys(STAGE_TO_RIPENESS.apple)).toEqual([
      "immature",
      "semi-mature",
      "mature",
    ]);
  });
});

describe("engine", () => {
  function fakeContext(order: string[]) {
    return {
      applyLoraAdapters: async (l: { path: string }[]) => {
        order.push(`lora ${l[0]!.path.split("/").pop()}`);
        await new Promise((r) => setTimeout(r, 5));
      },
      clearCache: async () => {
        order.push("clear");
      },
      completion: async () => {
        order.push("completion");
        await new Promise((r) => setTimeout(r, 5));
        return {
          content: '{"produce":"banana"}',
          text: "",
          timings: {
            prompt_n: 1,
            prompt_ms: 1,
            predicted_n: 1,
            predicted_ms: 1,
          },
        };
      },
      release: async () => {
        order.push("release");
      },
    } as never;
  }
  const req = (addon: PassRequest["addon"]): PassRequest => ({
    addon,
    system: "s",
    user: "u",
    schema: "{}",
  });

  test("switches the add-on only when it changes", async () => {
    const order: string[] = [];
    const engine = createEngine(fakeContext(order), "/m");
    await engine.run(req("pass1"), "file:///i.jpg");
    await engine.run(req("pass1"), "file:///i.jpg");
    await engine.run(req("banana"), "file:///i.jpg");
    expect(order).toEqual([
      "lora fruit_naming.gguf",
      "clear",
      "completion",
      "completion",
      "lora banana_stage.gguf",
      "clear",
      "completion",
    ]);
  });

  test("serial jobs never interleave and release waits for them", async () => {
    const order: string[] = [];
    const engine = createEngine(fakeContext(order), "/m");
    const a = engine.serial(async () => {
      await engine.run(req("pass1"), "x");
      await engine.run(req("apple"), "x");
    });
    const b = engine.serial(() => engine.run(req("tomato"), "x"));
    const done = engine.release();
    await Promise.all([a, b, done]);
    expect(order.filter((x) => x.startsWith("lora"))).toEqual([
      "lora fruit_naming.gguf",
      "lora apple_stage.gguf",
      "lora tomato_stage.gguf",
    ]);
    expect(order.at(-1)).toBe("release");
  });
});

describe("scanner", () => {
  function setup(badAnswer = false) {
    const events: string[] = [];
    let n = 0;
    const context = {
      applyLoraAdapters: async (l: { path: string }[]) => {
        events.push(`lora ${l[0]!.path.split("/").pop()}`);
        await new Promise((r) => setTimeout(r, 3));
      },
      clearCache: async () => undefined,
      completion: async (p: { messages: { content: unknown }[] }) => {
        events.push("completion");
        await new Promise((r) => setTimeout(r, 3));
        const first = String(p.messages[0]!.content).includes("first step");
        const content = badAnswer
          ? "nonsense"
          : first
            ? '{"produce":"banana"}'
            : '{"stage":"ripe"}';
        return {
          content,
          text: content,
          timings: {
            prompt_n: 1,
            prompt_ms: 1,
            predicted_n: 1,
            predicted_ms: 1,
          },
        };
      },
      release: async () => undefined,
    } as never;
    const deleted: string[] = [];
    const prepared: string[] = [];
    const scanner = createOnPhoneScanner("/m", () => {}, {
      loadEngine: async () => createEngine(context, "/m"),
      prepare: async () => {
        const uri = `file:///tmp/p${n++}.jpg`;
        prepared.push(uri);
        events.push(`prepare ${uri}`);
        return uri;
      },
      deleteTemp: (uri) => void deleted.push(uri),
    });
    return { events, deleted, prepared, scanner };
  }
  const photo = { uri: "file:///x.jpg", width: 10, height: 10 };

  test("overlapping scans run one after the other and clean up", async () => {
    const { events, deleted, prepared, scanner } = setup();
    const s = await scanner;
    const [a, b] = await Promise.all([s.scan(photo), s.scan(photo)]);
    expect(a.ripeness).toBe("ripe");
    expect(b.ripeness).toBe("ripe");
    // The second scan starts only after the first one's passes are done.
    const second = events.indexOf(`prepare ${prepared[1]}`);
    expect(
      events.slice(0, second).filter((e) => e === "completion"),
    ).toHaveLength(2);
    expect(deleted.sort()).toEqual([...prepared].sort());
  });

  test("the temporary image is deleted when the scan fails", async () => {
    const { deleted, prepared, scanner } = setup(true);
    const s = await scanner;
    await expect(s.scan(photo)).rejects.toThrow();
    expect(deleted).toEqual(prepared);
    expect(prepared).toHaveLength(1);
  });
});
