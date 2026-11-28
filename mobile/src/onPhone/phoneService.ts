// The "On this phone" service: scans run on the phone's own model, history is
// kept on the phone, and the reviewed guide and nutrition data are bundled in
// the app. It implements the same interface as the laptop service.
import bundled from "../data/bundled.json";
import {
  AppError,
  parseFacts,
  parseGuide,
  parseHealth,
  parseScan,
} from "../services";
import type {
  Facts,
  Guide,
  Produce,
  RipeWiseService,
  Scan,
  StorageAdapter,
} from "../types";
import type { OnPhoneScanner } from "./index";
import { PHONE_MODEL_LABEL } from "./prompts";

export const PHONE_HISTORY_KEY = "ripewise.phone-history.v1";
/** Storage cap when the user keeps everything (one row of local storage). */
const HARD_CAP = 1000;

type BundledGuide = Guide & { stage_points?: unknown };
const guides = bundled.guides as unknown as Record<Produce, BundledGuide>;
const facts = bundled.facts as unknown as Record<Produce, unknown>;

export function bundledGuide(produce: Produce): Guide {
  const { stage_points: _unused, ...guide } = guides[produce];
  return parseGuide(guide);
}
export function bundledFacts(produce: Produce): Facts {
  return parseFacts(facts[produce]);
}

export type PhoneServiceOptions = {
  storage: StorageAdapter;
  /** Loads the model if needed (this is the "Model loading" step). */
  getScanner(signal?: AbortSignal): Promise<OnPhoneScanner>;
  /** How many of the newest scans to keep (the "Keep history" setting); null keeps all. */
  keepLimit?(): number | null;
  /** Deletes the saved photo of a scan that was trimmed from history. */
  removePhoto?(id: string): Promise<void>;
  /** The model label saved with each scan; read when the scan runs. */
  modelLabel?(): string;
};

function argProduce(value: Produce | AbortSignal | undefined): Produce {
  return typeof value === "string" ? value : "banana";
}

export function createPhoneService(
  options: PhoneServiceOptions,
): RipeWiseService {
  const { storage } = options;
  let queue: Promise<unknown> = Promise.resolve();
  const mutate = <T>(job: () => Promise<T>): Promise<T> => {
    const run = queue.then(job);
    queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  };
  const active = (signal?: AbortSignal) => {
    if (signal?.aborted) throw new AppError("CANCELLED", "Request cancelled.");
  };
  async function read(): Promise<Scan[]> {
    const raw = await storage.getItem(PHONE_HISTORY_KEY);
    if (raw === null) return [];
    try {
      const values: unknown = JSON.parse(raw);
      if (!Array.isArray(values)) throw new Error();
      return values.map(parseScan);
    } catch {
      throw new AppError(
        "STORAGE_ERROR",
        "Saved scans on this phone could not be read.",
      );
    }
  }
  const write = (scans: Scan[]) =>
    storage.setItem(PHONE_HISTORY_KEY, JSON.stringify(scans));

  return {
    health: async (signal) => {
      active(signal);
      return parseHealth({ status: "ok", model_mode: "model" });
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
      if (!scan) throw new AppError("NOT_FOUND", "This scan has been deleted.");
      return scan;
    },
    deleteScan: (id, signal) =>
      mutate(async () => {
        active(signal);
        const scans = await read();
        if (!scans.some((scan) => scan.id === id))
          throw new AppError("NOT_FOUND", "This scan has been deleted.");
        await write(scans.filter((scan) => scan.id !== id));
      }),
    analysePhoto: async (photo, signal, expectedProduce) => {
      active(signal);
      let scanner: OnPhoneScanner;
      try {
        scanner = await options.getScanner(signal);
      } catch {
        throw new AppError(
          "MODEL_UNAVAILABLE",
          "The model on this phone could not be started. Download it again in Settings.",
          true,
        );
      }
      active(signal);
      const label = options.modelLabel?.() ?? PHONE_MODEL_LABEL;
      let scan: Scan;
      try {
        scan = await scanner.scan(photo, expectedProduce);
      } catch (error) {
        if (error instanceof AppError) throw error;
        console.warn("[onphone] scan failed:", String(error));
        throw new AppError(
          "MODEL_UNAVAILABLE",
          "The model could not assess this photo. Try again.",
          true,
        );
      }
      scan = { ...scan, inference: { ...scan.inference, model: label } };
      // The same guide a laptop scan carries: the latest bundled guide for the fruit.
      if (scan.status === "assessed" && scan.produce) {
        const { id, version } = guides[scan.produce];
        scan = { ...scan, guide: { id, version } };
      }
      if (signal?.aborted)
        throw new AppError("CANCELLED", "Request cancelled.");
      const saved = scan;
      await mutate(async () => {
        const all = [saved, ...(await read())];
        const keep = Math.min(options.keepLimit?.() ?? HARD_CAP, HARD_CAP);
        await write(all.slice(0, keep));
        for (const gone of all.slice(keep))
          void options.removePhoto?.(gone.id)?.catch(() => undefined);
      });
      return saved;
    },
    getFacts: async (produceOrSignal, maybeSignal) => {
      active(
        produceOrSignal instanceof AbortSignal ? produceOrSignal : maybeSignal,
      );
      return bundledFacts(argProduce(produceOrSignal));
    },
    getGuide: async (produceOrSignal, maybeSignal) => {
      active(
        produceOrSignal instanceof AbortSignal ? produceOrSignal : maybeSignal,
      );
      return bundledGuide(argProduce(produceOrSignal));
    },
  };
}
