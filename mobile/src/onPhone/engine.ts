// llama.rn glue: loads the base model and the vision projector once, then
// switches the LoRA add-on between passes. Everything runs on the phone.
import type { LlamaContext } from "llama.rn";
import type { PassRequest, PassRunner } from "./scan";

export const BASE_FILE = "Qwen3.5-0.8B-Q4_K_M.gguf";
export const MMPROJ_FILE = "mmproj-BF16.gguf";
export const ADDON_FILES = {
  pass1: "pass1_ep4.gguf",
  banana: "banana_ep6.gguf",
  apple: "apple_ep6.gguf",
  tomato: "tomato_ep5.gguf",
} as const;

/** 4 threads was fastest on the test phone (8 stalled on the little cores). */
export const THREADS = 4;
/** Each pass answers with one short JSON object. */
export const PASS_MAX_TOKENS = 64;

export type EngineLog = (message: string) => void;

export type Engine = {
  run: PassRunner;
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
  const ok = await context.initMultimodal({
    path: `${root}/${MMPROJ_FILE}`,
    use_gpu: false,
  });
  lap("projector loaded");
  if (!ok) {
    await context.release();
    throw new Error("The vision projector could not be loaded.");
  }

  let current: string | null = null;
  const run = async (request: PassRequest, imageUri: string) => {
    if (current !== request.addon) {
      t = Date.now();
      await context.applyLoraAdapters([
        { path: `${root}/addons/${ADDON_FILES[request.addon]}`, scaled: 1 },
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
  return { run, release: () => context.release() };
}
