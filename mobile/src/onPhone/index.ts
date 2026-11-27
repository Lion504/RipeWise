import type { Photo, Produce, Scan } from "../types";
import { loadEngine, type Engine, type EngineLog } from "./engine";
import { deleteTemp, prepareForModel } from "./image";
import { runScan, type PassLog } from "./scan";

export type OnPhoneScanner = {
  scan(photo: Photo, expectedProduce?: Produce): Promise<Scan>;
  release(): Promise<void>;
};

/** Loads the model from `modelDir` and returns a scanner that works offline. */
export async function createOnPhoneScanner(
  modelDir: string,
  log: EngineLog = () => {},
): Promise<OnPhoneScanner> {
  const engine: Engine = await loadEngine(modelDir, log);
  return {
    async scan(photo, expectedProduce) {
      const t0 = Date.now();
      const prepared = await prepareForModel(photo);
      log(`image prepared ${Date.now() - t0} ms`);
      const scan = await runScan(engine.run, prepared, {
        expectedProduce,
        log: (e: PassLog) => log(`${e.pass} attempt ${e.attempt}: ${e.ms} ms`),
      });
      log(`scan done ${Date.now() - t0} ms`);
      return scan;
    },
    release: () => engine.release(),
  };
}
