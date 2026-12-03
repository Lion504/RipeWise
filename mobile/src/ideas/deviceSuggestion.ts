// Writes the recipe suggestion with the on-device model, or falls back to the
// template. Finished sentences are kept in memory, so reopening a result is
// instant.
import type { Produce, Ripeness } from "../types";
import {
  buildSuggestionPrompt,
  resolveSuggestion,
  templateSuggestion,
  type SuggestionSource,
} from "./suggestion";
import type { Idea } from "./types";

export const SUGGESTION_TIMEOUT_MS = 20_000;

export type TextRequest = { system: string; user: string };
/** Asks the on-device model; null when it is not loaded, busy or stopped. */
export type WriteText = (
  request: TextRequest,
  signal?: AbortSignal,
) => Promise<string | null>;

export type Suggestion = { text: string; source: SuggestionSource };

const cacheKey = (
  produce: Produce,
  stage: Ripeness,
  recipes: Pick<Idea, "id">[],
) => `${produce}|${stage}|${recipes.map((r) => r.id).join(",")}`;

export function createSuggestionWriter(
  write: WriteText,
  options: { timeoutMs?: number; cache?: Map<string, Suggestion> } = {},
) {
  const timeoutMs = options.timeoutMs ?? SUGGESTION_TIMEOUT_MS;
  const cache = options.cache ?? new Map<string, Suggestion>();
  return {
    /** The finished sentence for these recipes, if one was written before. */
    cached(
      produce: Produce,
      stage: Ripeness,
      recipes: Pick<Idea, "id">[],
    ): Suggestion | undefined {
      return cache.get(cacheKey(produce, stage, recipes));
    },
    /**
     * The sentence for these recipes. Never rejects: a model that is not
     * loaded, is stopped, is too slow (20 s) or writes something that fails
     * the checks gives the template. Only a sentence that the model wrote
     * (or that failed the checks, which would fail again) is kept.
     */
    async suggest(
      produce: Produce,
      stage: Ripeness,
      recipes: Pick<Idea, "id" | "name" | "time" | "why">[],
      signal?: AbortSignal,
    ): Promise<Suggestion> {
      const key = cacheKey(produce, stage, recipes);
      const hit = cache.get(key);
      if (hit) return hit;
      const template = (): Suggestion => ({
        text: templateSuggestion(produce, stage, recipes),
        source: "template",
      });
      if (recipes.length === 0 || signal?.aborted) return template();
      const controller = new AbortController();
      const stop = () => controller.abort();
      signal?.addEventListener("abort", stop);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeout = new Promise<null>((resolve) => {
          timer = setTimeout(() => {
            controller.abort();
            resolve(null);
          }, timeoutMs);
        });
        const raw = await Promise.race([
          write(
            buildSuggestionPrompt(produce, stage, recipes),
            controller.signal,
          ).catch(() => null),
          timeout,
        ]);
        if (raw === null || controller.signal.aborted) return template();
        const { text, source } = resolveSuggestion(
          raw,
          produce,
          stage,
          recipes,
        );
        const result: Suggestion = { text, source };
        cache.set(key, result);
        return result;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", stop);
      }
    },
  };
}

export type SuggestionWriter = ReturnType<typeof createSuggestionWriter>;
