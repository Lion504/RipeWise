import { normalizeBackendUrl } from "../services";
import type { AppMode, Produce, Ripeness } from "../types";
import type { Idea } from "./types";
import type { IdeaSource } from "./ideaSource";

/**
 * Where ideas came from: `server` (live from the laptop's backend), `device`
 * (the recipes bundled in the app, searched on the phone) or `sample`
 * (preview mode, or the fallback when the server did not answer).
 */
export type IdeaOrigin = "server" | "device" | "sample";

/** Ideas plus where they came from. */
export type IdeaResult = {
  ideas: Idea[];
  origin: IdeaOrigin;
  /** One line from the server, only for the `server` origin. */
  suggestion?: string;
  /** Food-safety note from the server, only for the `server` origin. */
  note?: string;
};

export type RagIdeaSource = {
  ideasFor(
    produce: Produce,
    stage: Ripeness,
    signal?: AbortSignal,
  ): Promise<IdeaResult>;
};

export const RAG_TIMEOUT_MS = 8000;
export const RAG_LIMIT = 3;

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";
const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every(isText);

/** Checks a server answer for `/api/v1/recipes`. Bad recipes are dropped. */
export function parseRagIdeas(
  body: unknown,
  produce: Produce,
  stage: Ripeness,
): { ideas: Idea[]; suggestion: string; note: string } | null {
  if (typeof body !== "object" || body === null) return null;
  const r = body as Record<string, unknown>;
  if (r.produce !== produce || r.stage !== stage) return null;
  if (!Array.isArray(r.recipes)) return null;
  const ideas: Idea[] = [];
  for (const item of r.recipes) {
    if (typeof item !== "object" || item === null) continue;
    const x = item as Record<string, unknown>;
    if (
      x.produce !== produce ||
      x.stage !== stage ||
      !isText(x.id) ||
      !isText(x.name) ||
      !isText(x.why_this_stage) ||
      !isText(x.time) ||
      !isText(x.serves) ||
      !isTextList(x.ingredients) ||
      !isTextList(x.steps)
    )
      continue;
    ideas.push({
      id: x.id,
      produce,
      stage,
      name: x.name,
      time: x.time,
      serves: x.serves,
      why: x.why_this_stage,
      ingredients: x.ingredients,
      steps: x.steps,
    });
  }
  return {
    ideas,
    suggestion: isText(r.suggestion) ? r.suggestion.trim() : "",
    note: isText(r.note) ? r.note.trim() : "",
  };
}

/** Request address, with the query parameters encoded. */
export function recipesUrl(
  backendUrl: string,
  produce: Produce,
  stage: Ripeness,
  limit = RAG_LIMIT,
): string {
  const query = new URLSearchParams({
    produce,
    stage,
    limit: String(limit),
  });
  return `${normalizeBackendUrl(backendUrl)}/api/v1/recipes?${query}`;
}

/**
 * Recipe ideas for a scan result. Laptop server mode asks the backend; "On
 * this phone" mode retrieves from the bundled recipes (the corpus, the first
 * `RAG_LIMIT` for the produce and stage, in file order, as the backend does
 * without notes). Every other case (preview mode, no answer, a bad answer)
 * returns the fallback sample ideas.
 */
export function createRagIdeaSource(options: {
  getBackend: () => { mode: AppMode; url: string };
  fallback: IdeaSource;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): RagIdeaSource {
  const fetcher = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? RAG_TIMEOUT_MS;
  return {
    async ideasFor(produce, stage, signal) {
      const sample = async (): Promise<IdeaResult> => ({
        ideas: await options.fallback.ideasFor(produce, stage),
        origin: "sample",
      });
      const { mode, url } = options.getBackend();
      if (mode === "phone")
        return {
          ideas: (await options.fallback.ideasFor(produce, stage)).slice(
            0,
            RAG_LIMIT,
          ),
          origin: "device",
        };
      if (mode !== "api" || signal?.aborted) return sample();
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal?.addEventListener("abort", cancel);
      const timer = setTimeout(cancel, timeoutMs);
      try {
        const response = await fetcher(recipesUrl(url, produce, stage), {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (response.status !== 200) return sample();
        const parsed = parseRagIdeas(await response.json(), produce, stage);
        if (!parsed || parsed.ideas.length === 0) return sample();
        return {
          ideas: parsed.ideas,
          origin: "server",
          ...(parsed.suggestion ? { suggestion: parsed.suggestion } : {}),
          ...(parsed.note ? { note: parsed.note } : {}),
        };
      } catch {
        return sample();
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
      }
    },
  };
}
