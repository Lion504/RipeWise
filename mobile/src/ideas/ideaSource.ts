import type { AppMode, Produce, Ripeness } from "../types";
import {
  RAG_LIMIT,
  createRagIdeaSource,
  type IdeaOrigin,
  type IdeaResult,
} from "./ragIdeas";
import { sampleIdeas } from "./sampleIdeas";
import type { Idea } from "./types";

/** Where ideas come from. The team's RAG will answer the same question. */
export type IdeaSource = {
  ideasFor(produce: Produce, stage: Ripeness): Promise<Idea[]>;
};

/** Sample data from the recipe files, in file order. */
export const sampleIdeaSource: IdeaSource = {
  ideasFor: async (produce, stage) =>
    sampleIdeas.filter(
      (idea) => idea.produce === produce && idea.stage === stage,
    ),
};

/**
 * The one swap point. Laptop server mode asks the backend's recipe search;
 * "On this phone" mode retrieves from the bundled recipes; every other case
 * falls back to `sampleIdeaSource`.
 */
export function createIdeaSource(
  getBackend: () => { mode: AppMode; url: string },
) {
  return createRagIdeaSource({ getBackend, fallback: sampleIdeaSource });
}

/**
 * The ideas that need no network: the phone's own recipes in "On this phone"
 * mode, the sample recipes in every mode except laptop server mode (which
 * returns null). The bundled lookup is synchronous, so a screen can show the
 * final state at once.
 */
export function localIdeas(
  mode: AppMode,
  produce: Produce,
  stage: Ripeness,
): IdeaResult | null {
  if (mode === "api") return null;
  const found = sampleIdeas.filter(
    (idea) => idea.produce === produce && idea.stage === stage,
  );
  return mode === "phone"
    ? { ideas: found.slice(0, RAG_LIMIT), origin: "device" }
    : { ideas: found, origin: "sample" };
}

// Lower-case stage words, matching the app's display names (Turning ripe).
const stageWords: Record<Ripeness, string> = {
  unripe: "unripe",
  turning: "turning ripe",
  ripe: "ripe",
  overripe: "overripe",
};

/** "overripe banana", for chips and titles. */
export function fruitAtStage(produce: Produce, stage: Ripeness): string {
  return `${stageWords[stage]} ${produce}`;
}

/** "Ideas for an overripe banana". */
export function ideasTitle(produce: Produce, stage: Ripeness): string {
  const phrase = fruitAtStage(produce, stage);
  return `Ideas for ${/^[aeiou]/.test(phrase) ? "an" : "a"} ${phrase}`;
}

/** Short meta line for a list row: time and serves. */
export function ideaMeta(idea: Pick<Idea, "time" | "serves">): string {
  return [idea.time, idea.serves && servesText(idea.serves)]
    .filter(Boolean)
    .join(" · ");
}

/**
 * The backend's food-safety note (`FOOD_SAFETY_NOTE` in
 * backend/app/services/recipes.py), shown for ideas from the phone's own
 * recipes, so both places say the same thing.
 */
export const DEVICE_FOOD_SAFETY_NOTE =
  "These recipes are about taste and texture, not food safety. A photo cannot " +
  "tell if fruit is safe to eat: throw away fruit with mould, a sour or " +
  "fermented smell, or leaking liquid.";

/**
 * The one food-safety line: the server's note for server ideas, the full
 * note for the phone's own recipes, else the app's short line.
 */
export function foodSafetyNote(
  origin: IdeaOrigin | undefined,
  serverNote: string | undefined,
  appNote: string,
): string {
  if (origin === "server" && serverNote) return serverNote;
  if (origin === "device") return DEVICE_FOOD_SAFETY_NOTE;
  return appNote;
}

/** Text with a capital first letter. */
export function capitalFirst(text: string): string {
  const trimmed = text.trim();
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/** "1" becomes "Serves 1"; other text only gets a capital first letter. */
export function servesText(serves: string): string {
  const value = serves.trim();
  if (/^\d+(\s*[–-]\s*\d+)?$/.test(value)) return `Serves ${value}`;
  return capitalFirst(value);
}

/** The first sentence of a text, for a short preview. */
export function firstSentence(text: string): string {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return (match ? match[0] : text).trim();
}
