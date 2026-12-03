import type { Photo, Produce, Scan } from "../types";
import {
  loadEngine,
  type Engine,
  type EngineLog,
  type TextRequest,
} from "./engine";
import { deleteTemp, prepareForModel } from "./image";
import { runScan, type PassLog } from "./scan";

export type OnPhoneScanner = {
  scan(photo: Photo, expectedProduce?: Produce): Promise<Scan>;
  /**
   * Plain text from the loaded model, for the recipe suggestion. It shares the
   * scan's model, never runs with a scan, and gives null when a scan is
   * running or starts, or when `signal` aborts.
   */
  writeText(request: TextRequest, signal?: AbortSignal): Promise<string | null>;
  release(): Promise<void>;
};

/** Parts that touch the phone; replaced in tests. */
export type ScannerDeps = {
  loadEngine: (dir: string, log: EngineLog) => Promise<Engine>;
  prepare: (photo: Photo) => Promise<string>;
  deleteTemp: (uri: string) => void;
};
const realDeps: ScannerDeps = {
  loadEngine,
  prepare: prepareForModel,
  deleteTemp,
};

/** Loads the model from `modelDir` and returns a scanner that works offline. */
export async function createOnPhoneScanner(
  modelDir: string,
  log: EngineLog = () => {},
  deps: ScannerDeps = realDeps,
): Promise<OnPhoneScanner> {
  const engine = await deps.loadEngine(modelDir, log);
  return {
    // A whole scan holds the engine, so scans never interleave.
    scan: (photo, expectedProduce) =>
      engine.serial(async () => {
        const t0 = Date.now();
        const prepared = await deps.prepare(photo);
        try {
          log(`image prepared ${Date.now() - t0} ms`);
          const scan = await runScan(engine.run, prepared, {
            expectedProduce,
            log: (e: PassLog) =>
              log(`${e.pass} attempt ${e.attempt}: ${e.ms} ms`),
          });
          log(`scan done ${Date.now() - t0} ms`);
          return scan;
        } finally {
          deps.deleteTemp(prepared);
        }
      }),
    writeText: (request, signal) => engine.text(request, signal),
    release: () => engine.release(),
  };
}
