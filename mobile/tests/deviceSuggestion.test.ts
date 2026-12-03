import { describe, expect, test } from "bun:test";
import {
  createSuggestionWriter,
  type Suggestion,
} from "../src/ideas/deviceSuggestion";
import { sampleIdeas } from "../src/ideas/sampleIdeas";

const recipes = sampleIdeas.filter(
  (i) => i.produce === "banana" && i.stage === "overripe",
);
const GOOD = "<think>\n\n</think>\n\nBanana smoothie is soft and sweet.";

describe("suggestion writer", () => {
  test("model text is checked, shown and remembered", async () => {
    let calls = 0;
    const writer = createSuggestionWriter(async (request) => {
      calls++;
      expect(request.user).toContain("Scanned item: banana");
      return GOOD;
    });
    expect(writer.cached("banana", "overripe", recipes)).toBeUndefined();
    const first = await writer.suggest("banana", "overripe", recipes);
    expect(first).toEqual({
      text: "Banana smoothie is soft and sweet.",
      source: "model",
    });
    expect(writer.cached("banana", "overripe", recipes)).toEqual(first);
    expect(await writer.suggest("banana", "overripe", recipes)).toEqual(first);
    expect(calls).toBe(1);
  });
  test("a model that is not loaded gives the template and is asked again", async () => {
    let calls = 0;
    const writer = createSuggestionWriter(async () => {
      calls++;
      return null;
    });
    const out = await writer.suggest("banana", "overripe", recipes);
    expect(out.source).toBe("template");
    expect(writer.cached("banana", "overripe", recipes)).toBeUndefined();
    await writer.suggest("banana", "overripe", recipes);
    expect(calls).toBe(2);
  });
  test("text that fails the checks gives the template, kept to save time", async () => {
    let calls = 0;
    const writer = createSuggestionWriter(async () => {
      calls++;
      return "It is safe to eat. Banana smoothie.";
    });
    const out = await writer.suggest("banana", "overripe", recipes);
    expect(out.source).toBe("template");
    await writer.suggest("banana", "overripe", recipes);
    expect(calls).toBe(1);
  });
  test("a failing model gives the template", async () => {
    const writer = createSuggestionWriter(async () => {
      throw new Error("native");
    });
    expect((await writer.suggest("banana", "overripe", recipes)).source).toBe(
      "template",
    );
  });
  test("after the timeout the template is shown and the call is aborted", async () => {
    let aborted = false;
    const writer = createSuggestionWriter(
      (_request, signal) =>
        new Promise<string | null>((resolve) =>
          signal?.addEventListener("abort", () => {
            aborted = true;
            resolve(null);
          }),
        ),
      { timeoutMs: 20 },
    );
    const out = await writer.suggest("banana", "overripe", recipes);
    expect(out.source).toBe("template");
    expect(aborted).toBe(true);
    expect(writer.cached("banana", "overripe", recipes)).toBeUndefined();
  });
  test("an abort from the caller stops the model call", async () => {
    const controller = new AbortController();
    let seen: AbortSignal | undefined;
    const writer = createSuggestionWriter(
      (_request, signal) =>
        new Promise<string | null>((resolve) => {
          seen = signal;
          signal?.addEventListener("abort", () => resolve(GOOD));
        }),
    );
    const pending = writer.suggest(
      "banana",
      "overripe",
      recipes,
      controller.signal,
    );
    controller.abort();
    const out: Suggestion = await pending;
    expect(seen?.aborted).toBe(true);
    expect(out.source).toBe("template");
    expect(writer.cached("banana", "overripe", recipes)).toBeUndefined();
  });
});
