// Pure decisions about the on-phone model state. No React or native imports,
// so they can be tested on their own.
import type { AppMode } from "../types";
import { PHONE_MODEL_LABEL, PHONE_MODEL_UPDATE_LABEL } from "./prompts";

export type ModelStateLike = {
  phase: "checking" | "absent" | "downloading" | "ready" | "error";
  doneBytes: number;
  update?: boolean;
  error?: string;
};

/** A model is on the phone: the current one, or an older complete one with an update waiting. */
export function modelUsable(model: ModelStateLike): boolean {
  return model.phase === "ready" || model.update === true;
}

/** Only a phone that cannot run the model is moved to sample mode. */
export function shouldUseSample(args: {
  ready: boolean;
  mode: AppMode;
  supported: boolean;
}): boolean {
  return args.ready && args.mode === "phone" && !args.supported;
}

/** The model label saved with a scan that runs now. */
export function scanModelLabel(model: ModelStateLike): string {
  return model.update === true ? PHONE_MODEL_UPDATE_LABEL : PHONE_MODEL_LABEL;
}

export type ScanCard =
  | "none"
  | "update-ready"
  | "update-downloading"
  | "update-failed"
  | "missing"
  | "paused"
  | "downloading"
  | "failed";
export type ScanButton = "camera" | "download" | "resume" | "retry" | "none";

/**
 * What the Scan screen shows about the model: an optional card above the main
 * button, and what the main button does. Only "On this phone" on a supported
 * phone shows anything.
 */
export function scanCardState(args: {
  mode: AppMode;
  supported: boolean;
  model: ModelStateLike;
}): { card: ScanCard; button: ScanButton } {
  const { mode, supported, model } = args;
  const camera = { card: "none", button: "camera" } as const;
  if (mode !== "phone" || !supported) return camera;
  if (model.phase === "checking" || model.phase === "ready") return camera;
  if (model.update === true) {
    const card: ScanCard =
      model.phase === "downloading"
        ? "update-downloading"
        : model.phase === "error"
          ? "update-failed"
          : "update-ready";
    return { card, button: "camera" };
  }
  if (model.phase === "downloading")
    return { card: "downloading", button: "none" };
  if (model.phase === "error") return { card: "failed", button: "retry" };
  return model.doneBytes > 0
    ? { card: "paused", button: "resume" }
    : { card: "missing", button: "download" };
}
