import type {
  Facts,
  Guide,
  Health,
  Photo,
  Produce,
  RipeWiseService,
  Scan,
  ScanPage,
  Settings,
  StorageAdapter,
} from "./types";
import {
  sampleFacts,
  sampleGuide,
  sampleScans,
  newSampleScan,
} from "./sampleData";

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryable = false,
  ) {
    super(message);
    this.name = "AppError";
  }
}
const invalid = (): never => {
  throw new AppError(
    "INVALID_RESPONSE",
    "The server returned an unreadable response. Please try again.",
    true,
  );
};
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : invalid();
const text = (value: unknown): string =>
  typeof value === "string" && value.trim().length > 0 ? value : invalid();
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map(text) : invalid();
const number = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : invalid();
const integer = (value: unknown): number =>
  Number.isInteger(number(value)) ? (value as number) : invalid();
function member<T extends string>(value: unknown, choices: readonly T[]): T {
  return typeof value === "string" && choices.includes(value as T)
    ? (value as T)
    : invalid();
}
function date(value: unknown): string {
  const s = text(value);
  const match =
    /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?(?:Z|\+00:00)$/.exec(s);
  const timestamp = Date.parse(s);
  return match &&
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 19) === match[1]
    ? s
    : invalid();
}
function sourceUrl(value: unknown): string {
  const s = text(value);
  try {
    const url = new URL(s);
    if (url.protocol === "https:" && !url.username && !url.password) return s;
  } catch {}
  return invalid();
}

export function normalizeBackendUrl(value: string): string {
  try {
    const url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !["", "/"].includes(url.pathname)
    )
      throw new Error();
    return url.origin;
  } catch {
    throw new AppError(
      "INVALID_ADDRESS",
      "Enter an HTTP or HTTPS address such as http://192.168.1.100:8000. Leave out paths, passwords and query parameters.",
    );
  }
}
export function parseScan(value: unknown): Scan {
  const r = record(value),
    inference = record(r.inference);
  const status = member(r.status, ["assessed", "unclear", "unsupported"]);
  const produce =
    r.produce === null
      ? null
      : member(r.produce, ["banana", "apple", "tomato"]);
  const ripeness =
    r.ripeness === null
      ? null
      : member(r.ripeness, ["unripe", "turning", "ripe", "overripe"]);
  const visible_condition =
    r.visible_condition === null
      ? null
      : member(r.visible_condition, [
          "no_obvious_defects",
          "minor_defects",
          "major_defects",
          "possible_decay",
        ]);
  const g = r.guide === null ? null : record(r.guide);
  const guide =
    g === null ? null : { id: text(g.id), version: text(g.version) };
  const mode = member(inference.mode, ["model", "mock"]);
  const model = inference.model === null ? null : text(inference.model);
  if (
    (mode === "mock" && model !== null) ||
    (mode === "model" && model === null)
  )
    invalid();
  if (
    status === "assessed" &&
    (produce === null || (ripeness === null && visible_condition === null))
  )
    invalid();
  if (
    status !== "assessed" &&
    (ripeness !== null || visible_condition !== null)
  )
    invalid();
  if (status === "unsupported" && (produce !== null || guide !== null))
    invalid();
  const limitations = strings(r.limitations);
  if (
    status === "assessed" &&
    (ripeness === null || visible_condition === null) &&
    limitations.length === 0
  )
    invalid();
  return {
    id: text(r.id),
    created_at: date(r.created_at),
    status,
    produce,
    ripeness,
    visible_condition,
    observations: strings(r.observations),
    selection_note: text(r.selection_note),
    limitations,
    guide,
    inference: { mode, model, duration_ms: integer(inference.duration_ms) },
  };
}
export function parseHistory(value: unknown): ScanPage {
  const r = record(value);
  if (!Array.isArray(r.items)) invalid();
  const limit = integer(r.limit),
    offset = integer(r.offset),
    total = integer(r.total);
  const items = (r.items as unknown[]).map(parseScan);
  if (
    limit < 1 ||
    limit > 100 ||
    items.length > limit ||
    items.length > Math.max(0, total - offset)
  )
    invalid();
  return { items, limit, offset, total };
}
export function parseFacts(value: unknown): Facts {
  const r = record(value),
    source = record(r.source);
  const status = member(r.status, ["live", "cached", "stale", "unavailable"]);
  const produce = member(r.produce, ["banana", "apple", "tomato"]);
  if (r.basis_g !== 100) invalid();
  let nutrients: Facts["nutrients"] = null,
    fetched_at: string | null = null,
    expires_at: string | null = null;
  if (status === "unavailable") {
    if (r.nutrients !== null || r.fetched_at !== null || r.expires_at !== null)
      invalid();
  } else {
    const n = record(r.nutrients);
    nutrients = {
      energy_kcal: number(n.energy_kcal),
      fat_g: number(n.fat_g),
      sugars_g: number(n.sugars_g),
      carbohydrates_g: number(n.carbohydrates_g),
      protein_g: number(n.protein_g),
    };
    fetched_at = date(r.fetched_at);
    expires_at = date(r.expires_at);
    if (Date.parse(expires_at) <= Date.parse(fetched_at)) invalid();
  }
  return {
    produce,
    basis_g: 100,
    status,
    nutrients,
    fetched_at,
    expires_at,
    source: { provider: text(source.provider), url: sourceUrl(source.url) },
  };
}
export function parseGuide(value: unknown): Guide {
  const r = record(value);
  const produce = member(r.produce, ["banana", "apple", "tomato"]);
  if (!Array.isArray(r.sources)) invalid();
  return {
    id: text(r.id),
    version: text(r.version),
    produce,
    title: text(r.title),
    points: strings(r.points),
    sources: (r.sources as unknown[]).map((value) => {
      const s = record(value),
        accessed_at = text(s.accessed_at);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(accessed_at) ||
        !Number.isFinite(Date.parse(accessed_at)) ||
        new Date(accessed_at).toISOString().slice(0, 10) !== accessed_at
      )
        invalid();
      return { title: text(s.title), url: sourceUrl(s.url), accessed_at };
    }),
  };
}
export function parseHealth(value: unknown): Health {
  const r = record(value);
  return {
    status: member(r.status, ["ok"]),
    model_mode: member(r.model_mode, ["mock", "model"]),
  };
}

export type ApiOptions = {
  fetch?: typeof fetch;
  timeoutMs?: number;
  scanTimeoutMs?: number;
  platform?: "native" | "web";
  nativeFile?: (uri: string) => Blob | Promise<Blob>;
};
async function nativePhotoFile(uri: string): Promise<Blob> {
  // require, not import(): in a development app import() fetches a separate bundle, and
  // Expo reloads the whole app when its hot-reload socket is down (as it is through
  // `just share-iphone --tunnel`), so the scan never started.
  const { File } =
    require("expo-file-system") as typeof import("expo-file-system");
  const file = new File(uri);
  if (!file.exists)
    throw new AppError(
      "INVALID_REQUEST",
      "This photo is no longer available. Take a new photo.",
    );
  return file;
}
const friendlyErrors: Record<string, string> = {
  IMAGE_TOO_LARGE:
    "This photo is too large. Take a smaller photo (up to 10 MiB and 20 million pixels).",
  UNSUPPORTED_IMAGE_FORMAT: "Please use a JPEG or PNG photo.",
  INVALID_REQUEST: "The photo or request could not be read. Try another photo.",
  NOT_FOUND: "This item is no longer available.",
  INVALID_MODEL_RESPONSE:
    "The assessment could not be read. No result was saved.",
  MODEL_UNAVAILABLE:
    "The assessment model is unavailable. Try again when it is running.",
  MODEL_TIMEOUT: "The assessment took too long. Please try again.",
  INTERNAL_ERROR:
    "The server could not finish this request. Please try again later.",
};
export function createApiService(
  address: string,
  options: ApiOptions = {},
): RipeWiseService {
  const base = normalizeBackendUrl(address),
    fetcher = options.fetch ?? fetch;
  async function request(
    path: string,
    init: RequestInit = {},
    signal?: AbortSignal,
    scan = false,
  ): Promise<unknown> {
    if (signal?.aborted) throw new AppError("CANCELLED", "Request cancelled.");
    const controller = new AbortController();
    let timedOut = false;
    const cancel = () => controller.abort();
    signal?.addEventListener("abort", cancel);
    const timer = setTimeout(
      () => {
        timedOut = true;
        controller.abort();
      },
      scan ? (options.scanTimeoutMs ?? 90000) : (options.timeoutMs ?? 10000),
    );
    try {
      const response = await fetcher(base + path, {
        ...init,
        signal: controller.signal,
        headers: { Accept: "application/json", ...init.headers },
      });
      if (!response.ok) {
        let code = "HTTP_ERROR",
          retryable = response.status >= 500;
        try {
          const r = record(await response.json()),
            e = record(r.error);
          code = text(e.code);
          if (typeof e.retryable === "boolean") retryable = e.retryable;
        } catch {}
        throw new AppError(
          code,
          friendlyErrors[code] ??
            "The server could not complete this request. Check the connection and try again.",
          retryable,
        );
      }
      if (response.status === 204) return undefined;
      try {
        return await response.json();
      } catch {
        return invalid();
      }
    } catch (error) {
      if (timedOut)
        throw new AppError(
          "TIMEOUT",
          scan
            ? "The request timed out. It may still finish on the server. Check History before sending the photo again."
            : "The server did not respond in time. Check its address and your Wi-Fi.",
          true,
        );
      if (signal?.aborted)
        throw new AppError("CANCELLED", "Request cancelled.");
      if (error instanceof AppError) throw error;
      throw new AppError(
        "CONNECTION_ERROR",
        "Could not reach the server. Check the address and use the same Wi-Fi network.",
        true,
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
  return {
    health: async (signal) => parseHealth(await request("/health", {}, signal)),
    getHistory: async (limit = 20, offset = 0, signal) => {
      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        !Number.isInteger(offset) ||
        offset < 0
      )
        throw new AppError("INVALID_REQUEST", "Invalid history page.");
      return parseHistory(
        await request(
          `/api/v1/scans?limit=${limit}&offset=${offset}`,
          {},
          signal,
        ),
      );
    },
    getScan: async (id, signal) =>
      parseScan(
        await request(`/api/v1/scans/${encodeURIComponent(id)}`, {}, signal),
      ),
    deleteScan: async (id, signal) => {
      await request(
        `/api/v1/scans/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        signal,
      );
    },
    getFacts: async (
      produceOrSignal?: Produce | AbortSignal,
      maybeSignal?: AbortSignal,
    ) => {
      const produce =
        typeof produceOrSignal === "string" ? produceOrSignal : "banana";
      const signal =
        produceOrSignal instanceof AbortSignal ? produceOrSignal : maybeSignal;
      return parseFacts(await request(`/api/v1/facts/${produce}`, {}, signal));
    },
    getGuide: async (
      produceOrSignal?: Produce | AbortSignal,
      maybeSignal?: AbortSignal,
    ) => {
      const produce =
        typeof produceOrSignal === "string" ? produceOrSignal : "banana";
      const signal =
        produceOrSignal instanceof AbortSignal ? produceOrSignal : maybeSignal;
      return parseGuide(await request(`/api/v1/guides/${produce}`, {}, signal));
    },
    analysePhoto: async (photo, signal, expectedProduce) => {
      if (
        !photo.uri ||
        !Number.isInteger(photo.width) ||
        !Number.isInteger(photo.height) ||
        photo.width <= 0 ||
        photo.height <= 0
      )
        throw new AppError(
          "INVALID_REQUEST",
          "Take a clear photo before continuing.",
        );
      if (photo.width * photo.height > 20000000)
        throw new AppError("IMAGE_TOO_LARGE", friendlyErrors.IMAGE_TOO_LARGE!);
      const mime = photo.mimeType ?? "image/jpeg";
      if (!["image/jpeg", "image/png"].includes(mime))
        throw new AppError(
          "UNSUPPORTED_IMAGE_FORMAT",
          friendlyErrors.UNSUPPORTED_IMAGE_FORMAT!,
        );
      const filename = mime === "image/png" ? "item.png" : "item.jpg";
      const body = new FormData();
      if (options.platform === "web") {
        const image = await fetcher(photo.uri, { signal });
        const blob = await image.blob();
        if (blob.size > 10485760)
          throw new AppError(
            "IMAGE_TOO_LARGE",
            friendlyErrors.IMAGE_TOO_LARGE!,
          );
        body.append("image", blob, filename);
      } else {
        if (signal?.aborted)
          throw new AppError("CANCELLED", "Request cancelled.");
        let file: Blob;
        try {
          file = await (options.nativeFile ?? nativePhotoFile)(photo.uri);
        } catch (error) {
          if (error instanceof AppError) throw error;
          throw new AppError(
            "INVALID_REQUEST",
            "This photo could not be read. Take a new photo.",
          );
        }
        if (signal?.aborted)
          throw new AppError("CANCELLED", "Request cancelled.");
        if (!Number.isFinite(file.size) || file.size <= 0)
          throw new AppError(
            "INVALID_REQUEST",
            "This photo could not be read. Take a new photo.",
          );
        if (file.size > 10485760)
          throw new AppError(
            "IMAGE_TOO_LARGE",
            friendlyErrors.IMAGE_TOO_LARGE!,
          );
        body.append("image", file, filename);
      }
      if (expectedProduce) {
        body.append("expected_produce", expectedProduce);
      }
      return parseScan(
        await request("/api/v1/scans", { method: "POST", body }, signal, true),
      );
    },
  };
}

export const SETTINGS_KEY = "ripewise.settings.v1";
export const PREVIEW_HISTORY_KEY = "ripewise.preview-history.v1";
// First-launch mode from EXPO_PUBLIC_DEFAULT_MODE: only a valid value counts.
export function defaultSettings(address?: string, mode?: string): Settings {
  let backendUrl = "http://192.168.1.100:8000";
  if (address) {
    try {
      backendUrl = normalizeBackendUrl(address);
    } catch {}
  }
  return {
    mode: mode === "api" || mode === "phone" ? mode : "preview",
    backendUrl,
    appearance: "light",
    savePhotos: true,
    keepHistory: "all",
  };
}
const KEEP_HISTORY = ["50", "200", "all"] as const;
// Settings saved before these two existed have no fields: keep photos and everything.
function keepHistoryOrDefault(value: unknown): Settings["keepHistory"] {
  return typeof value === "string" &&
    (KEEP_HISTORY as readonly string[]).includes(value)
    ? (value as Settings["keepHistory"])
    : "all";
}
function savePhotosOrDefault(value: unknown): boolean {
  return typeof value === "boolean" ? value : true;
}
/** Number of newest scans to keep, or null for no limit. */
export function historyLimit(keep: Settings["keepHistory"]): number | null {
  return keep === "all" ? null : Number(keep);
}
const APPEARANCES = ["light", "dark", "system"] as const;
// Settings saved before the appearance setting existed have no field: use light.
function appearanceOrDefault(value: unknown): Settings["appearance"] {
  return typeof value === "string" &&
    (APPEARANCES as readonly string[]).includes(value)
    ? (value as Settings["appearance"])
    : "light";
}
export async function readSettings(
  storage: StorageAdapter,
  defaults: Settings,
): Promise<Settings> {
  const raw = await storage.getItem(SETTINGS_KEY);
  if (!raw) return defaults;
  try {
    const data = record(JSON.parse(raw));
    return {
      mode: member(data.mode, ["preview", "api", "phone"]),
      backendUrl: normalizeBackendUrl(text(data.backendUrl)),
      appearance: appearanceOrDefault(data.appearance),
      savePhotos: savePhotosOrDefault(data.savePhotos),
      keepHistory: keepHistoryOrDefault(data.keepHistory),
    };
  } catch {
    return defaults;
  }
}
export async function saveSettings(
  storage: StorageAdapter,
  settings: Settings,
): Promise<void> {
  const clean = {
    mode: member(settings.mode, ["preview", "api", "phone"]),
    backendUrl: normalizeBackendUrl(settings.backendUrl),
    appearance: appearanceOrDefault(settings.appearance),
    savePhotos: savePhotosOrDefault(settings.savePhotos),
    keepHistory: keepHistoryOrDefault(settings.keepHistory),
  };
  await storage.setItem(SETTINGS_KEY, JSON.stringify(clean));
}
export function createPreviewService(
  storage: StorageAdapter,
): RipeWiseService & { reset(): Promise<void> } {
  let queue = Promise.resolve();
  async function read(): Promise<Scan[]> {
    const raw = await storage.getItem(PREVIEW_HISTORY_KEY);
    if (raw === null) {
      await storage.setItem(PREVIEW_HISTORY_KEY, JSON.stringify(sampleScans));
      return sampleScans.map(parseScan);
    }
    try {
      const values: unknown = JSON.parse(raw);
      if (!Array.isArray(values)) throw new Error();
      const scans = values.map(parseScan);
      if (scans.some((scan) => scan.inference.mode !== "mock"))
        throw new Error();
      return scans;
    } catch {
      throw new AppError(
        "PREVIEW_STORAGE",
        "Saved preview records could not be read. Reset sample history in Settings.",
      );
    }
  }
  async function mutate<T>(operation: () => Promise<T>): Promise<T> {
    const run = queue.then(operation);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
  function active(signal?: AbortSignal) {
    if (signal?.aborted) throw new AppError("CANCELLED", "Request cancelled.");
  }
  return {
    health: async (signal) => {
      active(signal);
      throw new AppError(
        "PREVIEW_MODE",
        "Switch to API mode to check a real server connection.",
      );
    },
    getHistory: async (limit = 20, offset = 0, signal) => {
      active(signal);
      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100 ||
        !Number.isInteger(offset) ||
        offset < 0
      )
        throw new AppError("INVALID_REQUEST", "Invalid history page.");
      await queue;
      const scans = await read();
      return {
        items: scans.slice(offset, offset + limit),
        total: scans.length,
        limit,
        offset,
      };
    },
    getScan: async (id, signal) => {
      active(signal);
      await queue;
      const scan = (await read()).find((item) => item.id === id);
      if (!scan)
        throw new AppError(
          "NOT_FOUND",
          "This preview record has been deleted.",
        );
      return scan;
    },
    deleteScan: async (id, signal) =>
      mutate(async () => {
        active(signal);
        const scans = await read();
        if (!scans.some((scan) => scan.id === id))
          throw new AppError(
            "NOT_FOUND",
            "This preview record has been deleted.",
          );
        await storage.setItem(
          PREVIEW_HISTORY_KEY,
          JSON.stringify(scans.filter((scan) => scan.id !== id)),
        );
      }),
    analysePhoto: async (_photo, signal, expectedProduce) =>
      mutate(async () => {
        active(signal);
        const scan = newSampleScan(expectedProduce);
        const scans = await read();
        await storage.setItem(
          PREVIEW_HISTORY_KEY,
          JSON.stringify([scan, ...scans].slice(0, 200)),
        );
        return scan;
      }),
    getFacts: async (
      produceOrSignal?: Produce | AbortSignal,
      maybeSignal?: AbortSignal,
    ) => {
      const signal =
        produceOrSignal instanceof AbortSignal ? produceOrSignal : maybeSignal;
      active(signal);
      const produce =
        typeof produceOrSignal === "string" ? produceOrSignal : "banana";
      if (produce === "apple") {
        return parseFacts({
          produce: "apple",
          basis_g: 100,
          status: "cached",
          nutrients: {
            energy_kcal: 52,
            fat_g: 0.4,
            sugars_g: 10.3,
            carbohydrates_g: 11.4,
            protein_g: 0.3,
          },
          source: {
            provider: "fruityvice",
            url: "https://www.fruityvice.com/api/fruit/apple",
          },
          fetched_at: "2026-11-15T00:00:00Z",
          expires_at: "2026-11-16T00:00:00Z",
        });
      }
      if (produce === "tomato") {
        return parseFacts({
          produce: "tomato",
          basis_g: 100,
          status: "cached",
          nutrients: {
            energy_kcal: 18,
            fat_g: 0.2,
            sugars_g: 2.6,
            carbohydrates_g: 3.9,
            protein_g: 0.9,
          },
          source: {
            provider: "fruityvice",
            url: "https://www.fruityvice.com/api/fruit/tomato",
          },
          fetched_at: "2026-11-15T00:00:00Z",
          expires_at: "2026-11-16T00:00:00Z",
        });
      }
      return parseFacts(sampleFacts);
    },
    getGuide: async (
      produceOrSignal?: Produce | AbortSignal,
      maybeSignal?: AbortSignal,
    ) => {
      const signal =
        produceOrSignal instanceof AbortSignal ? produceOrSignal : maybeSignal;
      active(signal);
      const produce =
        typeof produceOrSignal === "string" ? produceOrSignal : "banana";
      if (produce === "apple") {
        return parseGuide({
          id: "apple-selection",
          version: "1",
          produce: "apple",
          title: "Choosing apples by visible appearance and condition",
          points: [
            "Unripe apples often display a dull green ground color.",
            "Ground color shifts from green to pale yellow-green with developing blush.",
            "Ripe apples show vibrant, full varietal coloration with bright, taut skin.",
            "Overripe apples exhibit skin wrinkling or soft mealy texture.",
            "Minor superficial russeting is cosmetic; large soft bruises indicate decay.",
            "Store apples in refrigerator crisper at 0°C–4°C with high humidity.",
            "Crisp ripe apples are ideal for fresh eating; softer apples for baking.",
          ],
          sources: [
            {
              title: "USDA United States Standards for Grades of Apples",
              url: "https://www.ams.usda.gov/grades-standards/apple-grades-standards",
              accessed_at: "2026-11-15",
            },
          ],
        });
      }
      if (produce === "tomato") {
        return parseGuide({
          id: "tomato-selection",
          version: "1",
          produce: "tomato",
          title: "Choosing tomatoes by visible color stage and condition",
          points: [
            "Green tomatoes show a completely green surface with firm flesh.",
            "Breaker to turning tomatoes display first break in color over 10% to 30% of surface.",
            "Ripe tomatoes show full pink to red coloration over more than 90% of surface.",
            "Overripe tomatoes exhibit very deep red color, skin wrinkling, and softness.",
            "Minor radial growth cracks are acceptable; avoid tomatoes with soft rot or mold.",
            "Store ripe tomatoes stem-side down at room temperature (13°C–21°C); avoid refrigeration.",
            "Firm ripe tomatoes are best for slicing and salads; softer tomatoes for sauces.",
          ],
          sources: [
            {
              title:
                "USDA United States Standards for Grades of Fresh Tomatoes",
              url: "https://www.ams.usda.gov/grades-standards/tomato-grades-standards",
              accessed_at: "2026-11-15",
            },
          ],
        });
      }
      return parseGuide(sampleGuide);
    },
    reset: async () =>
      mutate(() =>
        storage.setItem(PREVIEW_HISTORY_KEY, JSON.stringify(sampleScans)),
      ),
  };
}

/**
 * Deletes every saved scan through the active service, one page at a time.
 * Photos are removed with `removePhoto`. Stops at the first failure and throws
 * it, so the caller can report that some scans may remain.
 */
export async function deleteAllScans(
  service: RipeWiseService,
  removePhoto: (id: string) => Promise<void>,
  signal?: AbortSignal,
): Promise<number> {
  let deleted = 0;
  for (;;) {
    const page = await service.getHistory(50, 0, signal);
    if (page.items.length === 0) return deleted;
    for (const scan of page.items) {
      await service.deleteScan(scan.id, signal);
      deleted += 1;
      void removePhoto(scan.id).catch(() => undefined);
    }
  }
}

/**
 * Deletes scans beyond the newest `limit`, through the active service. History
 * lists newest first, so everything from offset `limit` on is older. Photos are
 * removed with `removePhoto`. Stops at the first failure and throws it.
 */
export async function pruneHistory(
  service: RipeWiseService,
  limit: number | null,
  removePhoto: (id: string) => Promise<void>,
  signal?: AbortSignal,
): Promise<number> {
  if (limit === null) return 0;
  let deleted = 0;
  for (;;) {
    const page = await service.getHistory(50, limit, signal);
    if (page.items.length === 0) return deleted;
    for (const scan of page.items) {
      await service.deleteScan(scan.id, signal);
      deleted += 1;
      void removePhoto(scan.id).catch(() => undefined);
    }
  }
}
