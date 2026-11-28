// Prompts, answer schemas and fixed result texts for the two-pass ripeness
// add-ons. A line-for-line port of backend/app/services/addon_prompts.py
// (round 29), with the project name taken out of the two opening lines, as in
// the published model release (two_pass_client.py at the pinned revision). The
// add-ons were trained with exactly these words: change them only together
// with a new training round.
import type { Produce, Ripeness } from "../types";
import { MODEL_REVISION } from "./manifest";

export type Pass1Answer = "banana" | "apple" | "tomato" | "none" | "unclear";

export const PASS1_PROMPT = `You are the first step of a produce scanner.
Look at the photo and say which produce item it shows.
Answer with a single JSON object: {"produce": "banana" | "apple" | "tomato" | "none" | "unclear"}
- banana, apple or tomato: the photo clearly shows that fruit.
- none: the photo clearly shows none of these fruits (for example a car, person, shoe, landscape or another fruit).
- unclear: the photo is too blurry, dark or obstructed to tell.
Do not include any text outside the JSON object.`;
export const PASS1_USER = "Which produce is in this photo?";
export const PASS1_ENUM: string[] = [
  "banana",
  "apple",
  "tomato",
  "none",
  "unclear",
];

export const STAGE_USER = "What is the ripeness stage?";
export const STAGE_ENUM: Record<Produce, string[]> = {
  banana: ["unripe", "turning", "ripe", "overripe", "unclear"],
  apple: ["immature", "semi-mature", "mature", "unclear"],
  tomato: ["not_yet", "ready", "unclear"],
};
const STAGE_DESC: Record<Produce, string> = {
  banana: "Banana ripeness stages: 'unripe', 'turning', 'ripe', 'overripe'.",
  apple: "Apple ripeness stages: 'immature', 'semi-mature', 'mature'.",
  tomato:
    "Tomato ripeness stages: 'not_yet' (green or half-ripe) or 'ready' (fully ripe).",
};

/** Add-on stage to the app's four ripeness values. */
export const STAGE_TO_RIPENESS: Record<Produce, Record<string, Ripeness>> = {
  banana: {
    unripe: "unripe",
    turning: "turning",
    ripe: "ripe",
    overripe: "overripe",
  },
  apple: { immature: "unripe", "semi-mature": "turning", mature: "ripe" },
  tomato: { not_yet: "unripe", ready: "ripe" },
};

export function stagePrompt(fruit: Produce): string {
  const answers = STAGE_ENUM[fruit].map((x) => `"${x}"`).join(" | ");
  return `You are the ripeness step of a produce scanner. The photo shows a ${fruit}.
${STAGE_DESC[fruit]}
If the photo is too blurry or dark to judge, answer 'unclear'.
Answer with a single JSON object: {"stage": ${answers}}
Do not include any text outside the JSON object.`;
}

/** JSON schema (as a string, for llama.cpp's grammar builder) for one pass. */
export function answerSchema(key: "produce" | "stage", values: string[]) {
  return JSON.stringify({
    type: "object",
    properties: { [key]: { type: "string", enum: values } },
    required: [key],
    additionalProperties: false,
  });
}

export const CONDITION_LIMITATION =
  "Visible condition (bruises, decay) is not checked by this model.";
export const INSIDE_LIMITATION =
  "Firmness, taste and inside quality cannot be judged from a photo.";
const noOverripe = (produce: string) =>
  `This model cannot report overripe ${produce}s; a ${produce} past its best may still be shown as ripe.`;

const OBSERVATIONS: Record<Produce, Partial<Record<Ripeness, string>>> = {
  banana: {
    unripe: "The peel looks mostly green.",
    turning: "The peel shows a mix of green and yellow.",
    ripe: "The peel looks mostly yellow.",
    overripe: "The peel looks brown or heavily spotted.",
  },
  apple: {
    unripe: "The apple looks immature, with the colour of an early stage.",
    turning: "The apple looks semi-mature, part way to full colour.",
    ripe: "The apple looks mature, with full colour.",
  },
  tomato: {
    unripe: "The tomato looks green or only half-ripe.",
    ripe: "The tomato looks fully ripe.",
  },
};
const SELECTION_NOTES: Record<Produce, Partial<Record<Ripeness, string>>> = {
  banana: {
    unripe: "The photo suggests an unripe banana.",
    turning: "The photo suggests a banana that is turning ripe.",
    ripe: "The photo suggests a ripe banana.",
    overripe: "The photo suggests an overripe banana.",
  },
  apple: {
    unripe: "The photo suggests an unripe apple.",
    turning: "The photo suggests an apple that is turning ripe.",
    ripe: "The photo suggests a ripe apple.",
  },
  tomato: {
    unripe: "The photo suggests a tomato that is not yet ripe.",
    ripe: "The photo suggests a ripe tomato.",
  },
};

export type Texts = {
  observations: string[];
  selection_note: string;
  limitations: string[];
};

/** Texts for an assessed scan. */
export function resultTexts(produce: Produce, ripeness: Ripeness): Texts {
  const limitations = [CONDITION_LIMITATION, INSIDE_LIMITATION];
  if (produce !== "banana") limitations.push(noOverripe(produce));
  return {
    observations: [OBSERVATIONS[produce][ripeness]!],
    selection_note: SELECTION_NOTES[produce][ripeness]!,
    limitations,
  };
}

export const UNSUPPORTED_TEXTS: Texts = {
  observations: ["No banana, apple or tomato is visible in the photo."],
  selection_note: "RipeWise can grade bananas, apples and tomatoes only.",
  limitations: ["Other items cannot be assessed."],
};
export const UNCLEAR_PHOTO_TEXTS: Texts = {
  observations: [
    "The photo is too blurry, dark or blocked to tell what it shows.",
  ],
  selection_note:
    "Take another photo in good light with the whole item in view.",
  limitations: ["No assessment is made from an unclear photo."],
};
export const UNCLEAR_STAGE_TEXTS: Texts = {
  observations: ["The photo is too blurry or dark to judge the ripeness."],
  selection_note:
    "Take another photo in good light with the whole item in view.",
  limitations: ["No ripeness stage is given for an unclear photo."],
};

/** Label stored with phone scans: the released add-ons, by pinned revision. */
export const PHONE_MODEL_LABEL = `qwen3.5-0.8b + ripeness add-ons (release ${MODEL_REVISION.slice(0, 7)})`;
/** Label stored when the scan ran on an older, complete model while an update was waiting. */
export const PHONE_MODEL_UPDATE_LABEL =
  "qwen3.5-0.8b + ripeness add-ons (earlier release, update waiting)";
