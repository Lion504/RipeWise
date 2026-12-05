import { describe, expect, test } from "bun:test";
import { createEngine } from "../src/onPhone/engine";
import type { PassRequest } from "../src/onPhone/scan";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const req = (addon: PassRequest["addon"]): PassRequest => ({
  addon,
  system: "s",
  user: "u",
  schema: "{}",
});
const text = { system: "sys", user: "usr" };

/** A fake context. A text completion lasts until `stopCompletion` or `textMs`. */
function fake(textMs = 30, clearFails = false) {
  const order: string[] = [];
  let stopped: (() => void) | null = null;
  let running = 0;
  let overlap = false;
  const params: unknown[] = [];
  const context = {
    applyLoraAdapters: async (l: { path: string }[]) => {
      order.push(`lora ${l[0]!.path.split("/").pop()}`);
    },
    removeLoraAdapters: async () => {
      order.push("remove-lora");
    },
    clearCache: async () => {
      if (clearFails && order.includes("remove-lora")) throw new Error("boom");
      order.push("clear");
    },
    stopCompletion: async () => {
      order.push("stop");
      stopped?.();
    },
    completion: async (p: { messages: unknown[] }) => {
      const isText = p.messages.length === 2 && !("response_format" in p);
      order.push(isText ? "text-start" : "pass-start");
      params.push(p);
      running++;
      if (running > 1) overlap = true;
      await new Promise<void>((resolve) => {
        stopped = resolve;
        setTimeout(resolve, isText ? textMs : 5);
      });
      stopped = null;
      running--;
      order.push(isText ? "text-end" : "pass-end");
      return {
        content: isText ? "<think>\n\n</think>\n\nHello" : '{"produce":"x"}',
        text: "",
        timings: { prompt_n: 1, prompt_ms: 1, predicted_n: 1, predicted_ms: 1 },
      };
    },
    release: async () => {
      order.push("release");
    },
  };
  return {
    engine: createEngine(context as never, "/m"),
    order,
    params,
    overlap: () => overlap,
  };
}

describe("engine text", () => {
  test("writes text with no add-on, no image, thinking off, 128 tokens", async () => {
    const { engine, order, params } = fake(5);
    expect(await engine.text(text)).toBe("<think>\n\n</think>\n\nHello");
    expect(order).toEqual(["text-start", "text-end"]);
    expect(params[0]).toMatchObject({
      messages: [
        { role: "system", content: "sys" },
        { role: "user", content: "usr" },
      ],
      enable_thinking: false,
      temperature: 0,
      n_predict: 128,
    });
  });
  test("clears the add-on first, and the next scan applies its own again", async () => {
    const { engine, order } = fake(5);
    await engine.serial(() => engine.run(req("banana"), "x"));
    await engine.text(text);
    await engine.serial(() => engine.run(req("banana"), "x"));
    expect(order).toEqual([
      "lora banana_stage.gguf",
      "clear",
      "pass-start",
      "pass-end",
      "remove-lora",
      "clear",
      "text-start",
      "text-end",
      "lora banana_stage.gguf",
      "clear",
      "pass-start",
      "pass-end",
    ]);
  });
  test("a failing clearCache still forgets the add-on, so the next scan applies it", async () => {
    const { engine, order } = fake(5, true);
    await engine.serial(() => engine.run(req("banana"), "x"));
    await engine.text(text).catch(() => undefined);
    order.length = 0;
    await engine.serial(() => engine.run(req("banana"), "x"));
    expect(order[0]).toBe("lora banana_stage.gguf");
  });
  test("text calls on the base model leave the add-ons alone", async () => {
    const { engine, order } = fake(5);
    await engine.text(text);
    await engine.text(text);
    expect(order.filter((x) => x === "remove-lora")).toEqual([]);
    expect(order.filter((x) => x === "text-start")).toHaveLength(2);
  });
  test("a scan stops a running text call and does not wait for it", async () => {
    const { engine, order, overlap } = fake(2000);
    const writing = engine.text(text);
    await wait(10);
    const started = Date.now();
    await engine.serial(() => engine.run(req("pass1"), "x"));
    expect(Date.now() - started).toBeLessThan(500);
    expect(await writing).toBeNull();
    expect(order.indexOf("stop")).toBeLessThan(order.indexOf("pass-start"));
    expect(order.indexOf("text-end")).toBeLessThan(order.indexOf("pass-start"));
    expect(overlap()).toBe(false);
  });
  test("a text call is refused while a scan runs or waits", async () => {
    const { engine, order } = fake(5);
    const scan = engine.serial(async () => {
      await wait(20);
      await engine.run(req("pass1"), "x");
    });
    expect(await engine.text(text)).toBeNull();
    await scan;
    expect(order).not.toContain("text-start");
    // and works again afterwards
    expect(await engine.text(text)).not.toBeNull();
  });
  test("a text call that waits in the queue is dropped when a scan arrives", async () => {
    const { engine, order } = fake(50);
    const first = engine.text(text);
    const second = engine.text(text);
    await wait(10);
    await engine.serial(() => engine.run(req("apple"), "x"));
    expect(await first).toBeNull();
    expect(await second).toBeNull();
    expect(order.filter((x) => x === "text-start")).toHaveLength(1);
  });
  test("aborting the signal stops the call", async () => {
    const { engine, order } = fake(2000);
    const controller = new AbortController();
    const writing = engine.text(text, controller.signal);
    await wait(10);
    controller.abort();
    expect(await writing).toBeNull();
    expect(order).toContain("stop");
    expect(await engine.text(text, controller.signal)).toBeNull();
  });
  test("release stops a text call first", async () => {
    const { engine, order } = fake(2000);
    const writing = engine.text(text);
    await wait(10);
    await engine.release();
    expect(await writing).toBeNull();
    expect(order.at(-1)).toBe("release");
  });
});
