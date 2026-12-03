import { describe, expect, test } from "bun:test";
import { createIdeaSource, sampleIdeaSource } from "../src/ideas/ideaSource";
import {
  createRagIdeaSource,
  parseRagIdeas,
  recipesUrl,
} from "../src/ideas/ragIdeas";
import type { AppMode } from "../src/types";

const recipe = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  produce: "banana",
  stage: "overripe",
  name: `Recipe ${id}`,
  stage_label: "x",
  time: "30 minutes",
  serves: "4",
  why_this_stage: "soft bananas are sweet.",
  ingredients: ["3 bananas", "1 egg"],
  steps: ["Mash.", "Bake."],
  score: 0.9,
  ...extra,
});
const body = (extra: Record<string, unknown> = {}) => ({
  produce: "banana",
  stage: "overripe",
  suggestion: "Bake banana bread.",
  generated_by: "template",
  retrieval: "keyword",
  count: 2,
  recipes: [recipe("a"), recipe("b")],
  note: "Ideas are about taste, not food safety.",
  ...extra,
});
const reply = (json: unknown, status = 200) =>
  (async () => new Response(JSON.stringify(json), { status })) as never;
const source = (
  fetcher: typeof fetch,
  mode: AppMode = "api",
  timeoutMs?: number,
) =>
  createRagIdeaSource({
    getBackend: () => ({ mode, url: "http://192.168.1.5:8000/" }),
    fallback: sampleIdeaSource,
    fetch: fetcher,
    timeoutMs,
  });
const samples = sampleIdeaSource.ideasFor("banana", "overripe");

describe("parseRagIdeas", () => {
  test("maps a valid response", () => {
    const out = parseRagIdeas(body(), "banana", "overripe");
    expect(out?.suggestion).toBe("Bake banana bread.");
    expect(out?.note).toContain("food safety");
    expect(out?.ideas[0]).toEqual({
      id: "a",
      produce: "banana",
      stage: "overripe",
      name: "Recipe a",
      time: "30 minutes",
      serves: "4",
      why: "soft bananas are sweet.",
      ingredients: ["3 bananas", "1 egg"],
      steps: ["Mash.", "Bake."],
    });
  });
  test("drops recipes with missing or empty fields", () => {
    const bad = body({
      recipes: [
        recipe("a"),
        recipe("b", { name: undefined }),
        recipe("c", { why_this_stage: 3 }),
        recipe("d", { ingredients: [] }),
        recipe("e", { steps: ["ok", 5] }),
        recipe("f", { serves: undefined }),
        recipe("g", { time: undefined }),
        recipe("h", { stage: "ripe" }),
      ],
    });
    expect(
      parseRagIdeas(bad, "banana", "overripe")?.ideas.map((i) => i.id),
    ).toEqual(["a"]);
  });
  test("rejects a produce or stage mismatch and non-objects", () => {
    expect(parseRagIdeas(body(), "apple", "overripe")).toBeNull();
    expect(parseRagIdeas(body(), "banana", "ripe")).toBeNull();
    expect(parseRagIdeas(null, "banana", "ripe")).toBeNull();
    expect(
      parseRagIdeas({ ...body(), recipes: "x" }, "banana", "overripe"),
    ).toBeNull();
  });
});

describe("recipesUrl", () => {
  test("normalises the address and encodes the query", () => {
    expect(recipesUrl("http://192.168.1.5:8000/", "banana", "turning")).toBe(
      "http://192.168.1.5:8000/api/v1/recipes?produce=banana&stage=turning&limit=3",
    );
    expect(() => recipesUrl("not a url", "banana", "ripe")).toThrow();
  });
});

describe("createRagIdeaSource", () => {
  test("live result passes the suggestion and note through", async () => {
    let called = "";
    const out = await source((async (url: string) => {
      called = url;
      return new Response(JSON.stringify(body()));
    }) as never).ideasFor("banana", "overripe");
    expect(called).toContain("/api/v1/recipes?produce=banana&stage=overripe");
    expect(out.origin).toBe("server");
    expect(out.ideas).toHaveLength(2);
    expect(out.suggestion).toBe("Bake banana bread.");
    expect(out.note).toContain("food safety");
  });
  test("preview and phone mode never call the network", async () => {
    for (const mode of ["preview", "phone"] as const) {
      let calls = 0;
      const out = await source(
        (async () => {
          calls++;
          return new Response("{}");
        }) as never,
        mode,
      ).ideasFor("banana", "overripe");
      expect(calls).toBe(0);
      expect(out).toEqual({
        ideas: await samples,
        origin: mode === "phone" ? "device" : "sample",
      });
    }
  });
  test("phone mode retrieves from the bundled recipes, three at most, in file order", async () => {
    const find = (mode: AppMode) =>
      createIdeaSource(() => ({ mode, url: "http://x:1" }));
    for (const produce of ["banana", "apple", "tomato"] as const)
      for (const stage of ["unripe", "turning", "ripe", "overripe"] as const) {
        const all = await sampleIdeaSource.ideasFor(produce, stage);
        const device = await find("phone").ideasFor(produce, stage);
        expect(device.origin).toBe("device");
        expect(device.ideas).toEqual(all.slice(0, 3));
        expect(device.ideas.length).toBeGreaterThan(0);
        expect(device.suggestion).toBeUndefined();
        expect(device.note).toBeUndefined();
        expect((await find("preview").ideasFor(produce, stage)).origin).toBe(
          "sample",
        );
      }
  });
  test("falls back on network error, non-200, empty and invalid answers", async () => {
    const cases = [
      (async () => {
        throw new TypeError("Network request failed");
      }) as never,
      reply(body(), 500),
      reply(body({ recipes: [] })),
      reply(body({ produce: "apple" })),
      reply("nonsense"),
    ];
    for (const fetcher of cases) {
      const out = await source(fetcher).ideasFor("banana", "overripe");
      expect(out.origin).toBe("sample");
      expect(out.suggestion).toBeUndefined();
      expect(out.ideas).toEqual(await samples);
    }
  });
  test("falls back when the server never answers", async () => {
    const never = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) =>
        init.signal?.addEventListener("abort", () => reject(new Error("x"))),
      )) as never;
    const out = await source(never, "api", 20).ideasFor("banana", "overripe");
    expect(out.origin).toBe("sample");
    expect(out.ideas).toEqual(await samples);
  });
  test("an external abort stops the request", async () => {
    const controller = new AbortController();
    const never = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) =>
        init.signal?.addEventListener("abort", () => reject(new Error("x"))),
      )) as never;
    const pending = source(never).ideasFor(
      "banana",
      "overripe",
      controller.signal,
    );
    controller.abort();
    expect((await pending).origin).toBe("sample");
  });
  test("the app's source is sample data outside Laptop server mode", async () => {
    const out = await createIdeaSource(() => ({
      mode: "preview",
      url: "http://x:1",
    })).ideasFor("banana", "overripe");
    expect(out.origin).toBe("sample");
    expect(out.ideas).toEqual(await samples);
  });
});
