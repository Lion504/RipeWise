import { expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  photoCreditLine,
  recipePhotoCredits,
} from "../src/ideas/recipePhotoCredits";
import { sampleIdeas } from "../src/ideas/sampleIdeas";

const assetsDir = join(import.meta.dir, "../assets/recipes");
const notices = readFileSync(
  join(import.meta.dir, "../../THIRD_PARTY_NOTICES.md"),
  "utf8",
);
const creditIds = Object.keys(recipePhotoCredits).sort();
const ideaIds = sampleIdeas.map((i) => i.id);

test("every sample idea has a photo credit", () => {
  for (const id of ideaIds) {
    expect(recipePhotoCredits[id]).toBeDefined();
  }
});

test("every photo credit belongs to a sample idea", () => {
  for (const id of creditIds) {
    expect(ideaIds).toContain(id);
  }
});

test("the photo folder holds exactly one JPEG per credit", () => {
  const files = readdirSync(assetsDir).sort();
  expect(files).toEqual(creditIds.map((id) => `${id}.jpg`).sort());
});

test("each recipe photo is at most 200 KB", () => {
  for (const id of creditIds) {
    const size = statSync(join(assetsDir, `${id}.jpg`)).size;
    expect(size).toBeLessThanOrEqual(200 * 1024);
  }
});

test("every credit has an author, licence and https links", () => {
  for (const id of creditIds) {
    const c = recipePhotoCredits[id]!;
    expect(c.author.trim().length).toBeGreaterThan(0);
    expect(c.licence.trim().length).toBeGreaterThan(0);
    expect(c.licenceUrl).toStartWith("https://");
    expect(c.sourceUrl).toStartWith("https://");
  }
});

test("every credit's author and source appear in THIRD_PARTY_NOTICES.md", () => {
  for (const id of creditIds) {
    const c = recipePhotoCredits[id]!;
    expect(notices).toContain(c.author);
    expect(notices).toContain(c.sourceUrl);
  }
});

test("the credit line states the author and licence, and marks similar dishes", () => {
  expect(
    photoCreditLine({
      author: "Shisma",
      licence: "CC BY 4.0",
      licenceUrl: "https://creativecommons.org/licenses/by/4.0",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Apple_pie_24.jpg",
      similarDish: false,
    }),
  ).toBe("Photo: Shisma, CC BY 4.0");
  expect(
    photoCreditLine({
      author: "Dennis Klein klein2",
      licence: "CC0",
      licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
      sourceUrl: "https://unsplash.com/photos/TqWQIOCQ5No",
      similarDish: true,
    }),
  ).toBe("Photo: Dennis Klein klein2, CC0 (similar dish)");
});

test("an unknown recipe id has no credit", () => {
  expect(recipePhotoCredits["no-such-recipe"]).toBeUndefined();
});
