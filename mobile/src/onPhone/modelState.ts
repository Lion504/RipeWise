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
