// llama.rn glue: loads the base model and the vision projector once, then
// switches the LoRA add-on between passes. Everything runs on the phone.
import { SUGGESTION_MAX_TOKENS } from "../ideas/suggestion";
import type { LlamaContext } from "llama.rn";
import type { PassRequest, PassRunner } from "./scan";

// Paths inside the model folder (the same layout as the Hugging Face release).
export const BASE_FILE = "base/Qwen3.5-0.8B-Q4_K_M.gguf";
export const MMPROJ_FILE = "base/mmproj-BF16.gguf";
export const ADDON_FILES = {
  pass1: "addons/fruit_naming.gguf",
  banana: "addons/banana_stage.gguf",
  apple: "addons/apple_stage.gguf",
  tomato: "addons/tomato_stage.gguf",
} as const;

/** 4 threads was fastest on the test phone (8 stalled on the little cores). */
export const THREADS = 4;
/** Each pass answers with one short JSON object. */
export const PASS_MAX_TOKENS = 64;
/** A plain-text request (the recipe suggestion) is capped at this many tokens. */
export const TEXT_MAX_TOKENS = SUGGESTION_MAX_TOKENS;

/** A text-only request with no image and no add-on. */
export type TextRequest = { system: string; user: string };

export type EngineLog = (message: string) => void;

export type Engine = {
  /** One pass. Call it inside `serial` (a whole scan holds the lock). */
  run: PassRunner;
  /**
   * Runs `job` after every earlier pass or scan has finished. A text request
   * that is running or waiting is stopped first, so a scan never waits for one.
   */
  serial<T>(job: () => Promise<T>): Promise<T>;
  /**
   * Writes plain text with the loaded model (no image, no add-on, no
   * thinking). Returns null, and writes nothing, when a scan is running or
   * waiting, when a scan starts meanwhile, or when `signal` aborts.
   */
  text(request: TextRequest, signal?: AbortSignal): Promise<string | null>;
  release(): Promise<void>;
};

const plain = (uri: string) => uri.replace(/^file:\/\//, "");

/** `dir` holds the base model, the projector and an `addons/` folder. */
export async function loadEngine(
  dir: string,
  log: EngineLog = () => {},
): Promise<Engine> {
  // Loaded lazily so the browser preview and the tests never touch native code.
  const { initLlama } = require("llama.rn") as typeof import("llama.rn");
  const root = plain(dir).replace(/\/$/, "");
  let t = Date.now();
  const lap = (what: string) => {
    const now = Date.now();
    log(`${what} ${now - t} ms`);
    t = now;
  };
  const context: LlamaContext = await initLlama({
    model: `${root}/${BASE_FILE}`,
    n_ctx: 4096,
    n_threads: THREADS,
    n_gpu_layers: 0,
    n_parallel: 1,
    ctx_shift: false,
  });
  lap("model loaded");
  let ok = false;
  try {
    ok = await context.initMultimodal({
      path: `${root}/${MMPROJ_FILE}`,
      use_gpu: false,
    });
  } catch (error) {
    await context.release().catch(() => undefined);
    throw error;
  }
  lap("projector loaded");
  if (!ok) {
    await context.release().catch(() => undefined);
    throw new Error("The vision projector could not be loaded.");
  }
  return createEngine(context, root, log);
}

type Context = Pick<
  LlamaContext,
  | "applyLoraAdapters"
  | "removeLoraAdapters"
  | "clearCache"
  | "completion"
  | "stopCompletion"
  | "release"
>;

/** Wraps a loaded context. Exported so the add-on switching can be tested. */
export function createEngine(
  context: Context,
  root: string,
  log: EngineLog = () => {},
): Engine {
  let t = Date.now();
  const lap = (what: string) => {
    const now = Date.now();
    log(`${what} ${now - t} ms`);
    t = now;
  };
  let current: string | null = null;
  // One pass at a time: the add-on and the prompt cache are shared state.
  let queue: Promise<unknown> = Promise.resolve();
  // Scans that are running or waiting, and text requests that are not done.
  let scans = 0;
  const texts = new Set<{ cancelled: boolean; running: boolean }>();
  const cancelTexts = () => {
    for (const t of texts) {
      t.cancelled = true;
      if (t.running) void context.stopCompletion().catch(() => undefined);
    }
  };
  const serial = <T>(job: () => Promise<T>): Promise<T> => {
    scans += 1;
    cancelTexts(); // a scan never waits for a text request
    const result = queue.then(job, job);
    queue = result.then(
      () => undefined,
      () => undefined,
    );
    return result.finally(() => {
      scans -= 1;
    });
  };
  const runText = async (
    request: TextRequest,
    signal?: AbortSignal,
  ): Promise<string | null> => {
    if (scans > 0 || signal?.aborted) return null;
    const mine = { cancelled: false, running: false };
    texts.add(mine);
    const onAbort = () => {
      mine.cancelled = true;
      if (mine.running) void context.stopCompletion().catch(() => undefined);
    };
    signal?.addEventListener("abort", onAbort);
    try {
      // Waits its turn behind other passes, like everything on the context.
      const job = async (): Promise<string | null> => {
        if (mine.cancelled) return null;
        if (current !== null) {
          // The text call runs on the base model; the next scan applies its
          // own add-on again because `current` no longer matches.
          t = Date.now();
          await context.removeLoraAdapters();
          // No add-on is applied from here on, even if clearCache throws.
          current = null;
          await context.clearCache(false);
          lap("add-ons cleared for text");
        }
        if (mine.cancelled) return null;
        mine.running = true;
        const result = await context.completion(
          {
            messages: [
              { role: "system", content: request.system },
              { role: "user", content: request.user },
            ],
            enable_thinking: false,
            temperature: 0,
            n_predict: TEXT_MAX_TOKENS,
          },
          // A stop that arrived before the native call started is repeated.
          () => {
            if (mine.cancelled) void context.stopCompletion().catch(() => {});
          },
        );
        mine.running = false;
        log(
          `text: prompt ${result.timings.prompt_n} tok ${Math.round(result.timings.prompt_ms)} ms, ` +
            `gen ${result.timings.predicted_n} tok ${Math.round(result.timings.predicted_ms)} ms`,
        );
        return mine.cancelled ? null : (result.content ?? result.text);
      };
      const result = queue.then(job, job);
      queue = result.then(
        () => undefined,
        () => undefined,
      );
      return await result;
    } finally {
      mine.running = false;
      texts.delete(mine);
      signal?.removeEventListener("abort", onAbort);
    }
  };
  const runPass: PassRunner = async (
    request: PassRequest,
    imageUri: string,
  ) => {
    if (current !== request.addon) {
      t = Date.now();
      await context.applyLoraAdapters([
        { path: `${root}/${ADDON_FILES[request.addon]}`, scaled: 1 },
      ]);
      await context.clearCache(false);
      current = request.addon;
      lap(`add-on ${request.addon} applied`);
    }
    const result = await context.completion({
      messages: [
        { role: "system", content: request.system },
        {
          role: "user",
          content: [
            { type: "text", text: request.user },
            { type: "image_url", image_url: { url: imageUri } },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          strict: true,
          schema: JSON.parse(request.schema),
        },
      },
      enable_thinking: false,
      temperature: 0,
      n_predict: PASS_MAX_TOKENS,
    });
    const timings = result.timings;
    log(
      `pass ${request.addon}: prompt ${timings.prompt_n} tok ${Math.round(timings.prompt_ms)} ms, ` +
        `gen ${timings.predicted_n} tok ${Math.round(timings.predicted_ms)} ms`,
    );
    return result.content ?? result.text;
  };
  return {
    run: runPass,
    serial,
    text: runText,
    release: () => serial(() => context.release()),
  };
}
