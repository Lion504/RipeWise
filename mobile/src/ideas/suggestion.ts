// The one-sentence recipe suggestion that the on-device model writes. These
// parts are pure: the prompt, the clean-up of the model's reply, the checks and
// the template. They follow backend/app/services/recipes.py (the same prompt,
// `_clean`, the template sentence and the check rules).
import type { Produce, Ripeness } from "../types";
import { sampleIdeas } from "./sampleIdeas";
import type { Idea } from "./types";

/**
 * A reply must stay under this many words, as on the server (recipes.py
 * MAX_SUGGESTION_WORDS). The prompt asks for under 50 words.
 */
export const MAX_SUGGESTION_WORDS = 60;
/** A list reply is kept only when it has at most this many items. */
export const MAX_LIST_ITEMS = 2;
/** How many tokens the model may write: room for a full 60-word reply. */
export const SUGGESTION_MAX_TOKENS = 128;

export const SUGGESTION_PROMPT =
  "You are RipeWise. A user just scanned their produce. Write a short " +
  "suggestion of what to make with it, using ONLY the recipes given.\n" +
  "Rules:\n" +
  "1. Name one to three of the given recipes exactly as written and say " +
  "briefly why the ripeness stage suits them.\n" +
  "2. Never invent recipes, ingredients or steps.\n" +
  "3. Never say whether the food is safe to eat.\n" +
  "4. One or two sentences, under 50 words. No lists, no headings.";

type Named = Pick<Idea, "name" | "time" | "why">;

/** The system and user messages, the same as the backend sends. */
export function buildSuggestionPrompt(
  produce: Produce,
  stage: Ripeness,
  recipes: Named[],
): { system: string; user: string } {
  const lines = recipes.map((r) => `- ${r.name} (${r.time}): ${r.why}`);
  return {
    system: SUGGESTION_PROMPT,
    user: `Scanned item: ${produce}, ripeness: ${stage}.\nRecipes:\n${lines.join("\n")}`,
  };
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

/** The sentence used when there is no model text: built from the recipes. */
export function templateSuggestion(
  produce: Produce,
  stage: Ripeness,
  recipes: Pick<Idea, "name">[],
): string {
  if (recipes.length === 0)
    return `No stored recipe matches a ${stage} ${produce} yet.`;
  const label = recipes.length === 1 ? "Good match" : "Good matches";
  return `Your ${produce} is ${stage}. ${label}: ${joinNames(recipes.map((r) => r.name))}.`;
}

const LIST_MARK = /^\s*(?:[-*•]|\d+[.)])\s+/;

/**
 * Turns the model's raw reply into plain text, or "" when it cannot be used:
 * drops thinking, markdown bold and list numbers. A list is kept only when it
 * has at most two items and reads as at most two short sentences.
 */
export function cleanSuggestion(raw: string | null | undefined): string {
  let text = (raw ?? "").replace(/<think>[\s\S]*?<\/think>/g, "");
  if (/<\/?think>/.test(text)) return ""; // thinking that never finished
  text = text.replace(/\*\*|__|`/g, "");
  // "… sugar. 2. Item" on one line becomes two lines.
  text = text.replace(/(?<=[.:;!?])[ \t]+\d+[.)][ \t]+/g, "\n");
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const isList = lines.some((line) => LIST_MARK.test(line));
  if (!isList) return lines.join(" ").replace(/\s+/g, " ").trim();
  if (lines.length > MAX_LIST_ITEMS) return "";
  const items = lines.map((line) => {
    const item = line.replace(LIST_MARK, "").trim();
    return item && !/[.!?]$/.test(item) ? `${item}.` : item;
  });
  const joined = items.join(" ").replace(/\s+/g, " ").trim();
  const sentences = joined.split(/(?<=[.!?])\s+/).filter(Boolean);
  return sentences.length <= MAX_LIST_ITEMS ? joined : "";
}

// Same list as the backend: a model must not give a food-safety verdict.
export const SAFETY_VERDICT =
  /\b(safe to eat|is safe|not safe|unsafe|spoiled|rotten)\b/i;

// Words a short reference to a recipe can leave out.
const OPTIONAL = new Set([
  "a",
  "and",
  "with",
  "the",
  "simple",
  "classic",
  "quick",
  "homemade",
  "two",
  "ingredient",
]);

/** Brings "apples"/"apple", "baked"/"bake" and "tomatoes"/"tomato" together. */
export function stem(input: string): string {
  let word = input;
  if (/(ches|shes|sses|xes|zes|oes)$/.test(word)) word = word.slice(0, -2);
  else if (word.endsWith("ed") && word.length >= 5) word = word.slice(0, -2);
  else if (word.endsWith("s") && !word.endsWith("ss") && word.length >= 4)
    word = word.slice(0, -1);
  if (word.endsWith("e") && word.length >= 4) word = word.slice(0, -1);
  return word;
}

const wordList = (text: string): string[] =>
  (text.toLowerCase().match(/[a-z]+/g) ?? []).map(stem);
const OPTIONAL_STEMS = new Set([...OPTIONAL].map(stem));
// The fruit and its colour do not tell recipes apart: "a jelly" can mean
// "Green apple jelly", but "an apple" cannot mean any recipe.
const COMMON_STEMS = new Set(["banana", "apple", "tomato", "green"].map(stem));

// Cooking words that alone do not point at one recipe ("bake it", "fry").
const METHOD_STEMS = new Set(
  ["bake", "boil", "fry", "fried", "roast", "pickled", "pickle"].map(stem),
);

const keyWords = (name: string): string[] =>
  wordList(name).filter((w) => !OPTIONAL_STEMS.has(w));

/** The words that make a recipe name different from the others. */
export function distinctiveWords(name: string): string[] {
  const key = keyWords(name);
  const own = key.filter((w) => !COMMON_STEMS.has(w));
  return own.length > 0 ? own : key;
}

/** The text names the recipe: all of its distinctive words are there. */
export function mentions(name: string, text: string): boolean {
  const words = new Set(wordList(text));
  const need = distinctiveWords(name);
  if (need.length === 0 || !need.every((w) => words.has(w))) return false;
  // A cooking word alone ("pickle") does not name a recipe: the name must be
  // written out.
  if (need.every((w) => METHOD_STEMS.has(w))) return namesAsPhrase(name, text);
  return true;
}

/** The key words of the name appear together and in order. */
export function namesAsPhrase(name: string, text: string): boolean {
  const key = keyWords(name);
  const words = wordList(text).filter((w) => !OPTIONAL_STEMS.has(w));
  if (key.length === 0) return false;
  for (let i = 0; i + key.length <= words.length; i++)
    if (key.every((w, j) => words[i + j] === w)) return true;
  return false;
}

/** Why a model sentence cannot be shown, or null when it can. */
export function checkSuggestion(
  text: string,
  recipes: Pick<Idea, "id" | "name">[],
  corpus: Pick<Idea, "id" | "name">[] = sampleIdeas,
): string | null {
  if (!text.trim()) return "empty";
  if (/<\/?think>/.test(text)) return "unfinished thinking";
  if (SAFETY_VERDICT.test(text)) return "food-safety verdict";
  if (text.split(/\s+/).filter(Boolean).length >= MAX_SUGGESTION_WORDS)
    return "too long";
  if (!recipes.some((r) => mentions(r.name, text)))
    return "names no retrieved recipe";
  const retrieved = new Set(recipes.map((r) => r.id));
  const shown = new Set(recipes.flatMap((r) => keyWords(r.name)));
  const words = new Set(wordList(text));
  for (const other of corpus) {
    if (retrieved.has(other.id)) continue;
    if (namesAsPhrase(other.name, text)) return "names another recipe";
    // A short reference ("pancakes") also counts, unless the word belongs to
    // a retrieved recipe too.
    const own = distinctiveWords(other.name);
    if (
      own.every((w) => words.has(w)) &&
      own.some((w) => !shown.has(w) && !METHOD_STEMS.has(w))
    )
      return "names another recipe";
  }
  return null;
}

/** Where the final sentence came from. */
export type SuggestionSource = "model" | "template";

/** Cleans and checks the model's reply; falls back to the template. */
export function resolveSuggestion(
  raw: string | null | undefined,
  produce: Produce,
  stage: Ripeness,
  recipes: Pick<Idea, "id" | "name">[],
): { text: string; source: SuggestionSource; problem: string | null } {
  const cleaned = cleanSuggestion(raw);
  const problem = checkSuggestion(cleaned, recipes);
  if (problem === null) return { text: cleaned, source: "model", problem };
  return {
    text: templateSuggestion(produce, stage, recipes),
    source: "template",
    problem,
  };
}
