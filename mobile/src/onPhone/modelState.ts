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

const mbOf = (bytes: number) => Math.round(bytes / 1e6);

/**
 * Progress of a model update, counted from 0 over the update only. `doneBytes`
 * and `totalBytes` describe the whole model; `base` is `doneBytes` when the
 * update download started. Never negative, never above the total, never NaN.
 */
export function updateProgress(args: {
  doneBytes: number;
  totalBytes: number;
  base: number;
}): { doneMb: number; totalMb: number; fraction: number } {
  const num = (n: number) => (Number.isFinite(n) ? n : 0);
  const total = Math.max(0, num(args.totalBytes) - num(args.base));
  const done = Math.min(
    total,
    Math.max(0, num(args.doneBytes) - num(args.base)),
  );
  return {
    doneMb: mbOf(done),
    totalMb: mbOf(total),
    fraction: total > 0 ? done / total : 0,
  };
}

/**
 * The numbers to show once a download has stopped (paused or failed). The last
 * progress report can include a range that was not kept, so the amount really
 * on the phone (`diskDoneBytes`, when it could be read) replaces it. The start
 * point of an update is kept, so its "of N MB" does not change on a new try.
 */
export function stoppedProgress(args: {
  doneBytes: number;
  updateBase?: number;
  diskDoneBytes?: number;
}): { doneBytes: number; updateBase?: number } {
  const disk = args.diskDoneBytes;
  const doneBytes =
    disk !== undefined && Number.isFinite(disk) && disk >= 0
      ? disk
      : args.doneBytes;
  return {
    doneBytes,
    updateBase:
      args.updateBase === undefined
        ? undefined
        : Math.min(args.updateBase, doneBytes),
  };
}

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

/** What the main button of the Scan screen is, given the camera permission. */
export function scanMainButton(
  button: ScanButton,
  cameraDenied: boolean,
): ScanButton | "permission" {
  // Getting the model comes first: without it the camera is of no use yet.
  if (button !== "camera") return button;
  return cameraDenied ? "permission" : "camera";
}

/**
 * Whether the Scan screen tells the user that camera access was refused once
 * but can be asked for again. Never for a user who was not asked yet, and not
 * when refused for good (the "Camera access is off" card covers that).
 */
export function showCameraRefusedHint(args: {
  status: string;
  granted: boolean;
  canAskAgain: boolean;
  mainButton: ScanButton | "permission";
}): boolean {
  return (
    args.status === "denied" &&
    !args.granted &&
    args.canAskAgain &&
    args.mainButton === "camera"
  );
}

/** What a tap on the Settings "On this phone" row does on a supported phone. */
export function phoneRowAction(args: {
  mode: AppMode;
  model: ModelStateLike;
}): "select" | "download" {
  const { mode, model } = args;
  return modelUsable(model) && !(mode === "phone" && model.update === true)
    ? "select"
    : "download";
}

/**
 * The sub-line of the Settings "On this phone" row on a supported phone. It
 * names what a tap does. Null while downloading: the caller shows the progress.
 */
export function phoneRowText(args: {
  mode: AppMode;
  model: ModelStateLike;
  totalMb: number;
}): string | null {
  const { mode, model, totalMb } = args;
  if (model.phase === "ready")
    return "Works offline. Photos stay on the phone.";
  if (model.phase === "checking") return "Checking the model…";
  if (model.phase === "downloading") return null;
  const tapDownloads = phoneRowAction({ mode, model }) === "download";
  if (model.update === true) {
    if (model.phase === "error")
      return tapDownloads
        ? "Update download failed. Tap to try again."
        : "Works offline. The update download failed.";
    return tapDownloads
      ? "Model update ready. Tap to download."
      : "Works offline. A model update is ready.";
  }
  if (model.phase === "error") return "Download failed. Tap to try again.";
  return model.doneBytes > 0
    ? "Download paused. Tap to continue."
    : `Needs a one-time download of ${totalMb} MB. Tap to start.`;
}
