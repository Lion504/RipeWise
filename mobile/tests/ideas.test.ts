import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  capitalFirst,
  firstSentence,
  ideaMeta,
  ideasTitle,
  sampleIdeaSource,
  servesText,
} from "../src/ideas/ideaSource";
import { sampleIdeas } from "../src/ideas/sampleIdeas";
import type { Produce, Ripeness } from "../src/types";

const fruits: Produce[] = ["banana", "apple", "tomato"];
const stages: Ripeness[] = ["unripe", "turning", "ripe", "overripe"];

// Recipe names and stages as written in the recipe files, in file order.
function fileRecipes(fruit: Produce) {
  const text = readFileSync(
    join(__dirname, "../../data/recipes", `${fruit}.md`),
    "utf8",
  );
  return text
    .split(/^## Recipe: /m)
    .slice(1)
    .map((section) => ({
      name: section.split("\n")[0].trim(),
      stage: /- \*\*Stage:\*\* (\w+)/.exec(section)![1],
    }));
}

describe("sample ideas", () => {
  for (const fruit of fruits)
    for (const stage of stages)
      test(`${fruit} ${stage} returns the file's recipes in order`, async () => {
        const expected = fileRecipes(fruit)
          .filter((recipe) => recipe.stage === stage)
          .map((recipe) => recipe.name);
        const ideas = await sampleIdeaSource.ideasFor(fruit, stage);
        expect(ideas.map((idea) => idea.name)).toEqual(expected);
        for (const idea of ideas) {
          expect(idea.produce).toBe(fruit);
          expect(idea.stage).toBe(stage);
        }
      });

  test("a stage with no recipes returns an empty list", async () => {
    // Every real stage has recipes in the files, so use a stage that has none.
    const none = "none" as Ripeness;
    expect(await sampleIdeaSource.ideasFor("tomato", none)).toEqual([]);
  });

  test("every recipe in the files is present", () => {
    const total = fruits.reduce((n, f) => n + fileRecipes(f).length, 0);
    expect(sampleIdeas.length).toBe(total);
  });

  test("every idea has its text", () => {
    for (const idea of sampleIdeas) {
      expect(idea.name.trim()).not.toBe("");
      expect(idea.why.trim()).not.toBe("");
      expect(idea.ingredients.length).toBeGreaterThan(0);
      expect(idea.steps.length).toBeGreaterThan(0);
      for (const line of [...idea.ingredients, ...idea.steps])
        expect(line.trim()).not.toBe("");
    }
  });

  test("ids are unique", () => {
    const ids = sampleIdeas.map((idea) => idea.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("idea text helpers", () => {
  test("section title uses the right article", () => {
    expect(ideasTitle("banana", "overripe")).toBe(
      "Ideas for an overripe banana",
    );
    expect(ideasTitle("apple", "unripe")).toBe("Ideas for an unripe apple");
    expect(ideasTitle("tomato", "ripe")).toBe("Ideas for a ripe tomato");
  });

  test("meta line joins time and serves", () => {
    expect(ideaMeta({ time: "15 minutes", serves: "1–2" })).toBe(
      "15 minutes · Serves 1–2",
    );
    expect(ideaMeta({ time: "10 minutes", serves: "1" })).toBe(
      "10 minutes · Serves 1",
    );
  });

  test("serves text", () => {
    expect(servesText("1")).toBe("Serves 1");
    expect(servesText("4")).toBe("Serves 4");
    expect(servesText("1–2")).toBe("Serves 1–2");
    expect(servesText("3-4")).toBe("Serves 3-4");
    expect(servesText("1 loaf (about 10 slices)")).toBe(
      "1 loaf (about 10 slices)",
    );
    expect(servesText("makes 12")).toBe("Makes 12");
  });

  test("capital first letter", () => {
    expect(capitalFirst("a ripe banana is sweet.")).toBe(
      "A ripe banana is sweet.",
    );
    expect(capitalFirst("Already fine")).toBe("Already fine");
    expect(capitalFirst("")).toBe("");
  });

  test("first sentence", () => {
    expect(firstSentence("Soft and sweet. Blends well.")).toBe(
      "Soft and sweet.",
    );
    expect(firstSentence("No full stop")).toBe("No full stop");
  });
});

describe("localIdeas", () => {
  test("is synchronous for phone and preview, null for laptop server", async () => {
    const { localIdeas } = await import("../src/ideas/ideaSource");
    expect(localIdeas("api", "banana", "ripe")).toBeNull();
    expect(localIdeas("phone", "banana", "ripe")?.origin).toBe("device");
    expect(localIdeas("phone", "banana", "ripe")!.ideas.length).toBeLessThan(4);
    expect(localIdeas("sample", "banana", "ripe")?.origin).toBe("sample");
  });
});
