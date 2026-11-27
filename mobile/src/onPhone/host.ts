// Keeps one loaded model for the app: loads it the first time a scan needs it
// (the "Model loading" state) and frees it when the app stops using the phone.
import type { OnPhoneScanner } from "./index";

export type HostState = "idle" | "loading" | "ready" | "error";

export type ScannerHost = {
  readonly state: HostState;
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
  const listeners = new Set<(s: HostState) => void>();
  const set = (next: HostState) => {
    state = next;
    listeners.forEach((l) => l(next));
  };
  return {
    get state() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    get() {
      if (!pending) {
        set("loading");
        pending = load().then(
          (scanner) => {
            set("ready");
            return scanner;
          },
          (error) => {
            pending = null;
            set("error");
            throw error;
          },
        );
      }
      return pending;
    },
    async release() {
      const current = pending;
      pending = null;
      set("idle");
      if (current)
        await current.then(
          (s) => s.release(),
          () => undefined,
        );
    },
  };
}
