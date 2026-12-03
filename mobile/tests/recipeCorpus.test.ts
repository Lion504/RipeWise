import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sampleIdeas } from "../src/ideas/sampleIdeas";
import type { Idea } from "../src/ideas/types";
import type { Produce } from "../src/types";

const fruits: Produce[] = ["banana", "apple", "tomato"];

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function field(section: string, label: string): string {
  const match = new RegExp(`\\*\\*${label}:\\*\\*\\s*(.+)`).exec(section);
  if (!match) throw new Error(`missing ${label}`);
  return match[1].trim();
}

function block(section: string, title: string): string[] {
  const match = new RegExp(
    `\\*\\*${title}\\*\\*\\s*\\n([\\s\\S]*?)(?:\\n\\s*\\n|$)`,
  ).exec(section);
  if (!match) throw new Error(`missing ${title}`);
  return match[1]
    .split("\n")
    .map((line) => line.replace(/^\s*(?:[-*]|\d+\.)\s*/, "").trim())
    .filter(Boolean);
}

/** Parses a recipe file the way backend/app/services/recipes.py does. */
function parseCorpus(fruit: Produce): Idea[] {
  const text = readFileSync(
    join(__dirname, "../../data/recipes", `${fruit}.md`),
    "utf8",
  );
  return text
    .split(/^## Recipe:\s*/m)
    .slice(1)
    .map((chunk) => {
      const newline = chunk.indexOf("\n");
      const name = chunk.slice(0, newline).trim();
      const section = chunk.slice(newline + 1).split("\n---")[0];
      return {
        id: `${fruit}-${slug(name)}`,
        produce: fruit,
        name,
        stage: field(section, "Stage") as Idea["stage"],
        time: field(section, "Time"),
        serves: field(section, "Serves"),
        why: field(section, "Why this stage"),
        ingredients: block(section, "Ingredients"),
        steps: block(section, "Steps"),
      };
    });
}

describe("bundled recipes equal the corpus files", () => {
  const corpus = fruits.flatMap(parseCorpus);
  test("the corpus has recipes", () => {
    expect(corpus.length).toBeGreaterThan(20);
  });
  test("same recipes, same order, same text", () => {
    expect(sampleIdeas).toEqual(corpus);
  });
  for (const fruit of fruits)
    test(`${fruit}: every field matches`, () => {
      const bundled = sampleIdeas.filter((i) => i.produce === fruit);
      const files = corpus.filter((i) => i.produce === fruit);
      expect(bundled.map((i) => i.id)).toEqual(files.map((i) => i.id));
      files.forEach((file, i) => {
        const b = bundled[i];
        expect(b.name).toBe(file.name);
        expect(b.stage).toBe(file.stage);
        expect(b.time).toBe(file.time);
        expect(b.serves).toBe(file.serves);
        expect(b.why).toBe(file.why);
        expect(b.ingredients).toEqual(file.ingredients);
        expect(b.steps).toEqual(file.steps);
      });
    });
});
