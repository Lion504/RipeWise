// Keeps one loaded model for the app: loads it the first time a scan needs it
// (the "Model loading" state) and frees it when the app stops using the phone.
import type { OnPhoneScanner } from "./index";

export type HostState = "idle" | "loading" | "ready" | "error";

export type ScannerHost = {
  readonly state: HostState;
  /** The scanner if the model is loaded right now; never starts a load. */
  readonly loaded: OnPhoneScanner | null;
  subscribe(listener: (state: HostState) => void): () => void;
  /** Loads the model if needed and returns the scanner. */
  get(): Promise<OnPhoneScanner>;
  release(): Promise<void>;
};

export function createScannerHost(
  load: () => Promise<OnPhoneScanner>,
): ScannerHost {
  let state: HostState = "idle";
  let pending: Promise<OnPhoneScanner> | null = null;
  let loaded: OnPhoneScanner | null = null;
  // Every load and release runs after the one before it, so two model
  // contexts (about 1 GB each) never exist at once.
  let tail: Promise<unknown> = Promise.resolve();
  let generation = 0;
  const listeners = new Set<(s: HostState) => void>();
  const set = (next: HostState) => {
    state = next;
    listeners.forEach((l) => l(next));
  };
  return {
    get state() {
      return state;
    },
    get loaded() {
      return loaded;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get() {
      if (!pending) {
        const mine = generation;
        set("loading");
        const attempt = tail.then(load).then(
          async (scanner) => {
            if (mine !== generation) {
              // Released while loading: free the new model, report nothing.
              await scanner.release().catch(() => undefined);
              throw new Error("The model was released while it loaded.");
            }
            loaded = scanner;
            set("ready");
            return scanner;
          },
          (error) => {
            if (mine === generation) {
              pending = null;
              set("error");
            }
            throw error;
          },
        );
        pending = attempt;
        tail = attempt.catch(() => undefined);
      }
      return pending;
    },
    release() {
      generation += 1;
      const current = pending;
      pending = null;
      loaded = null;
      set("idle");
      const done = tail.then(() =>
        current?.then(
          (s) => s.release(),
          () => undefined,
        ),
      );
      tail = done.catch(() => undefined);
      return done.then(() => undefined);
    },
  };
}
