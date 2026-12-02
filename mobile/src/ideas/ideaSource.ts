import type { Produce, Ripeness } from "../types";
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

// The RAG replaces this one line.
export const ideaSource: IdeaSource = sampleIdeaSource;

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
