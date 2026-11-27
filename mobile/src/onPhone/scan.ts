// The on-phone two-pass scan. Mirrors backend/app/services/inference.py
// (execute_addon_inference): pass 1 names the fruit with the naming add-on,
// pass 2 grades that fruit's stage with its own add-on; an answer that cannot
// be parsed or is outside the allowed values is retried once. The result has
// the same shape as a scan from the backend API.
import type { Produce, Scan } from "../types";
import {
  ADDON_MODEL_LABEL,
  PASS1_ENUM,
  PASS1_PROMPT,
  PASS1_USER,
  STAGE_ENUM,
  STAGE_TO_RIPENESS,
  STAGE_USER,
  UNCLEAR_PHOTO_TEXTS,
  UNCLEAR_STAGE_TEXTS,
  UNSUPPORTED_TEXTS,
  answerSchema,
  resultTexts,
  stagePrompt,
  type Texts,
} from "./prompts";

export type AddonName = "pass1" | Produce;
export type PassRequest = {
  addon: AddonName;
  system: string;
  user: string;
  /** JSON schema string that constrains the answer. */
  schema: string;
};
/** Runs one pass on the model and returns its raw text. */
export type PassRunner = (
  request: PassRequest,
  imageUri: string,
) => Promise<string>;
export type PassLog = { pass: string; attempt: number; ms: number };
export type ScanOptions = {
  expectedProduce?: Produce;
  now?: () => number;
  log?: (entry: PassLog) => void;
  newId?: () => string;
};

export class InvalidModelAnswer extends Error {
  constructor() {
    super("The model gave no usable answer.");
  }
}

/** Same rules as the backend's extract_json_from_text. */
export function extractJson(text: string): Record<string, unknown> {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    const lines = cleaned.split("\n");
    if (lines[0]!.startsWith("```")) lines.shift();
    if (lines.length && lines[lines.length - 1]!.trim() === "```") lines.pop();
    cleaned = lines.join("\n").trim();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    try {
      parsed = JSON.parse(
        cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1),
      );
    } catch {
      throw new InvalidModelAnswer();
    }
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
    throw new InvalidModelAnswer();
  return parsed as Record<string, unknown>;
}

async function askPass(
  run: PassRunner,
  request: PassRequest,
  imageUri: string,
  key: "produce" | "stage",
  allowed: string[],
  options: ScanOptions,
): Promise<string> {
  const now = options.now ?? Date.now;
  for (const attempt of [1, 2]) {
    const started = now();
    const raw = await run(request, imageUri);
    options.log?.({ pass: key, attempt, ms: now() - started });
    let value: unknown;
    try {
      value = extractJson(raw)[key];
    } catch {
      value = undefined;
    }
    if (typeof value === "string" && allowed.includes(value)) return value;
  }
  throw new InvalidModelAnswer();
}

const article = (word: string) => (/^[aeiou]/.test(word) ? "an " : "a ") + word;

export async function runScan(
  run: PassRunner,
  imageUri: string,
  options: ScanOptions = {},
): Promise<Scan> {
  const now = options.now ?? Date.now;
  const started = now();
  const build = (
    status: Scan["status"],
    produce: Produce | null,
    ripeness: Scan["ripeness"],
    texts: Texts,
    extra: string[],
  ): Scan => ({
    id:
      options.newId?.() ??
      `${started.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    created_at: new Date(started).toISOString(),
    status,
    produce,
    ripeness,
    visible_condition: null,
    observations: texts.observations,
    selection_note: texts.selection_note,
    limitations: [...texts.limitations, ...extra],
    guide: null,
    inference: {
      mode: "model",
      model: ADDON_MODEL_LABEL,
      duration_ms: Math.max(1, now() - started),
    },
  });

  const fruit = await askPass(
    run,
    {
      addon: "pass1",
      system: PASS1_PROMPT,
      user: PASS1_USER,
      schema: answerSchema("produce", PASS1_ENUM),
    },
    imageUri,
    "produce",
    PASS1_ENUM,
    options,
  );
  if (fruit === "none")
    return build("unsupported", null, null, UNSUPPORTED_TEXTS, []);
  if (fruit === "unclear")
    return build("unclear", null, null, UNCLEAR_PHOTO_TEXTS, []);
  const produce = fruit as Produce;
  const extra: string[] = [];
  if (options.expectedProduce && options.expectedProduce !== produce)
    extra.push(
      `The photo looks like ${article(produce)}, not the ${options.expectedProduce} you selected.`,
    );

  const stage = await askPass(
    run,
    {
      addon: produce,
      system: stagePrompt(produce),
      user: STAGE_USER,
      schema: answerSchema("stage", STAGE_ENUM[produce]),
    },
    imageUri,
    "stage",
    STAGE_ENUM[produce],
    options,
  );
  if (stage === "unclear")
    return build("unclear", produce, null, UNCLEAR_STAGE_TEXTS, extra);
  const ripeness = STAGE_TO_RIPENESS[produce][stage]!;
  return build(
    "assessed",
    produce,
    ripeness,
    resultTexts(produce, ripeness),
    extra,
  );
}
