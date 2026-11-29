import { describe, expect, test } from "bun:test";
import {
  modelUsable,
  phoneRowAction,
  phoneRowText,
  scanCardState,
  scanMainButton,
  scanModelLabel,
  showCameraRefusedHint,
  shouldUseSample,
  stoppedProgress,
  updateProgress,
  type ModelStateLike,
} from "../src/onPhone/modelState";
import {
  PHONE_MODEL_LABEL,
  PHONE_MODEL_UPDATE_LABEL,
} from "../src/onPhone/prompts";

const m = (
  phase: ModelStateLike["phase"],
  extra: Partial<ModelStateLike> = {},
): ModelStateLike => ({ phase, doneBytes: 0, ...extra });

describe("modelUsable", () => {
  test("ready is usable", () => expect(modelUsable(m("ready"))).toBe(true));
  test("an older complete model with an update waiting is usable", () => {
    expect(modelUsable(m("absent", { update: true }))).toBe(true);
    expect(modelUsable(m("downloading", { update: true }))).toBe(true);
    expect(modelUsable(m("error", { update: true }))).toBe(true);
  });
  test("a missing, partial, failed or unchecked model is not usable", () => {
    expect(modelUsable(m("absent"))).toBe(false);
    expect(modelUsable(m("absent", { doneBytes: 5 }))).toBe(false);
    expect(modelUsable(m("downloading"))).toBe(false);
    expect(modelUsable(m("error"))).toBe(false);
    expect(modelUsable(m("checking"))).toBe(false);
    expect(modelUsable(m("absent", { update: false }))).toBe(false);
  });
});

describe("shouldUseSample", () => {
  test("only an unsupported phone on On this phone, once settings are read", () => {
    expect(
      shouldUseSample({ ready: true, mode: "phone", supported: false }),
    ).toBe(true);
    expect(
      shouldUseSample({ ready: true, mode: "phone", supported: true }),
    ).toBe(false);
    expect(
      shouldUseSample({ ready: false, mode: "phone", supported: false }),
    ).toBe(false);
    expect(
      shouldUseSample({ ready: true, mode: "api", supported: false }),
    ).toBe(false);
    expect(
      shouldUseSample({ ready: true, mode: "preview", supported: false }),
    ).toBe(false);
  });
});

describe("scanModelLabel", () => {
  test("names the earlier release while an update is waiting", () => {
    expect(scanModelLabel(m("absent", { update: true }))).toBe(
      PHONE_MODEL_UPDATE_LABEL,
    );
    expect(PHONE_MODEL_UPDATE_LABEL).toBe(
      "qwen3.5-0.8b + ripeness add-ons (earlier release, update waiting)",
    );
  });
  test("uses the pinned release label otherwise", () => {
    expect(scanModelLabel(m("ready"))).toBe(PHONE_MODEL_LABEL);
    expect(scanModelLabel(m("ready", { update: false }))).toBe(
      PHONE_MODEL_LABEL,
    );
  });
});

describe("scanCardState", () => {
  const on = (model: ModelStateLike) =>
    scanCardState({ mode: "phone", supported: true, model });
  test("a: ready or checking shows no card and the camera", () => {
    expect(on(m("ready"))).toEqual({ card: "none", button: "camera" });
    expect(on(m("checking"))).toEqual({ card: "none", button: "camera" });
  });
  test("b-d: an update keeps the camera and shows a card", () => {
    const up = { update: true, doneBytes: 100 };
    expect(on(m("absent", up))).toEqual({
      card: "update-ready",
      button: "camera",
    });
    expect(on(m("downloading", up))).toEqual({
      card: "update-downloading",
      button: "camera",
    });
    expect(on(m("error", up))).toEqual({
      card: "update-failed",
      button: "camera",
    });
  });
  test("e: no model, nothing downloaded", () => {
    expect(on(m("absent"))).toEqual({ card: "missing", button: "download" });
    expect(on(m("absent", { update: false }))).toEqual({
      card: "missing",
      button: "download",
    });
  });
  test("f: paused download", () => {
    expect(on(m("absent", { doneBytes: 10 }))).toEqual({
      card: "paused",
      button: "resume",
    });
  });
  test("g: downloading has no main button", () => {
    expect(on(m("downloading", { doneBytes: 10 }))).toEqual({
      card: "downloading",
      button: "none",
    });
  });
  test("h: failed download offers try again", () => {
    expect(on(m("error", { error: "x" }))).toEqual({
      card: "failed",
      button: "retry",
    });
  });
  test("api, preview and unsupported phones show nothing", () => {
    for (const mode of ["api", "preview"] as const)
      expect(
        scanCardState({ mode, supported: true, model: m("absent") }),
      ).toEqual({ card: "none", button: "camera" });
    expect(
      scanCardState({ mode: "phone", supported: false, model: m("absent") }),
    ).toEqual({ card: "none", button: "camera" });
  });
});

describe("scanMainButton", () => {
  test("the camera button gives way to the permission button when access is off", () => {
    expect(scanMainButton("camera", false)).toBe("camera");
    expect(scanMainButton("camera", true)).toBe("permission");
  });
  test("getting the model comes before the camera permission", () => {
    for (const button of ["download", "resume", "retry", "none"] as const) {
      expect(scanMainButton(button, true)).toBe(button);
      expect(scanMainButton(button, false)).toBe(button);
    }
  });
});

describe("the Settings On this phone row", () => {
  const row = (
    mode: "phone" | "api" | "preview",
    model: ModelStateLike,
  ): [string, string | null] => [
    phoneRowAction({ mode, model }),
    phoneRowText({ mode, model, totalMb: 813 }),
  ];
  test("a ready model is selected by a tap", () => {
    for (const mode of ["phone", "api", "preview"] as const)
      expect(row(mode, m("ready"))).toEqual([
        "select",
        "Works offline. Photos stay on the phone.",
      ]);
  });
  test("a waiting update is downloaded by a tap only when the mode is already phone", () => {
    const model = m("absent", { update: true, doneBytes: 800 });
    expect(row("phone", model)).toEqual([
      "download",
      "Model update ready. Tap to download.",
    ]);
    for (const mode of ["api", "preview"] as const)
      expect(row(mode, model)).toEqual([
        "select",
        "Works offline. A model update is ready.",
      ]);
  });
  test("a failed update names the retry only where a tap retries", () => {
    const model = m("error", { update: true, doneBytes: 800 });
    expect(row("phone", model)).toEqual([
      "download",
      "Update download failed. Tap to try again.",
    ]);
    expect(row("api", model)).toEqual([
      "select",
      "Works offline. The update download failed.",
    ]);
  });
  test("without a usable model a tap always downloads", () => {
    for (const mode of ["phone", "api", "preview"] as const) {
      expect(row(mode, m("absent"))).toEqual([
        "download",
        "Needs a one-time download of 813 MB. Tap to start.",
      ]);
      expect(row(mode, m("absent", { doneBytes: 5 }))).toEqual([
        "download",
        "Download paused. Tap to continue.",
      ]);
      expect(row(mode, m("error"))).toEqual([
        "download",
        "Download failed. Tap to try again.",
      ]);
    }
  });
  test("checking has its own text and downloading leaves the text to the progress line", () => {
    expect(
      phoneRowText({ mode: "phone", model: m("checking"), totalMb: 813 }),
    ).toBe("Checking the model…");
    expect(
      phoneRowText({ mode: "phone", model: m("downloading"), totalMb: 813 }),
    ).toBeNull();
    expect(
      phoneRowText({
        mode: "api",
        model: m("downloading", { update: true }),
        totalMb: 813,
      }),
    ).toBeNull();
  });
});

describe("updateProgress", () => {
  const total = 813e6;
  const base = 800e6;
  const at = (done: number, b = base) =>
    updateProgress({ doneBytes: done, totalBytes: total, base: b });
  test("counts from 0 over the update only", () => {
    expect(at(800e6)).toEqual({ doneMb: 0, totalMb: 13, fraction: 0 });
    expect(at(806e6)).toEqual({ doneMb: 6, totalMb: 13, fraction: 6 / 13 });
    expect(at(813e6)).toEqual({ doneMb: 13, totalMb: 13, fraction: 1 });
  });
  test("is clamped", () => {
    expect(at(700e6).doneMb).toBe(0);
    expect(at(700e6).fraction).toBe(0);
    expect(at(900e6)).toEqual({ doneMb: 13, totalMb: 13, fraction: 1 });
  });
  test("never divides by zero or shows NaN", () => {
    expect(at(813e6, 813e6)).toEqual({ doneMb: 0, totalMb: 0, fraction: 0 });
    expect(at(813e6, 900e6)).toEqual({ doneMb: 0, totalMb: 0, fraction: 0 });
    const bad = updateProgress({
      doneBytes: NaN,
      totalBytes: Infinity,
      base: NaN,
    });
    expect(Number.isNaN(bad.fraction)).toBe(false);
    expect(Number.isNaN(bad.doneMb)).toBe(false);
    expect(Number.isNaN(bad.totalMb)).toBe(false);
  });
});

describe("showCameraRefusedHint", () => {
  const hint = (
    status: string,
    granted: boolean,
    canAskAgain: boolean,
    mainButton: Parameters<typeof showCameraRefusedHint>[0]["mainButton"],
  ) => showCameraRefusedHint({ status, granted, canAskAgain, mainButton });
  test("shows when refused once, can ask again and the button is Open camera", () => {
    expect(hint("denied", false, true, "camera")).toBe(true);
  });
  test("not for a user who was never asked", () => {
    expect(hint("undetermined", false, true, "camera")).toBe(false);
  });
  test("not when granted", () => {
    expect(hint("granted", true, true, "camera")).toBe(false);
    expect(hint("denied", true, true, "camera")).toBe(false);
  });
  test("not when refused for good", () => {
    expect(hint("denied", false, false, "camera")).toBe(false);
  });
  test("not when the main button is something else", () => {
    for (const button of [
      "permission",
      "download",
      "resume",
      "retry",
      "none",
    ] as const)
      expect(hint("denied", false, true, button)).toBe(false);
  });
});

describe("stoppedProgress", () => {
  test("shows what is really on the phone, not the last report", () => {
    expect(stoppedProgress({ doneBytes: 808, diskDoneBytes: 800 })).toEqual({
      doneBytes: 800,
      updateBase: undefined,
    });
  });
  test("keeps the start point of an update over a pause or a failed try", () => {
    expect(
      stoppedProgress({ doneBytes: 808, updateBase: 800, diskDoneBytes: 806 }),
    ).toEqual({ doneBytes: 806, updateBase: 800 });
  });
  test("an update that failed in its first range shows 0 of the full update on the next try", () => {
    const total = 813;
    const stopped = stoppedProgress({
      doneBytes: 808,
      updateBase: 800,
      diskDoneBytes: 800,
    });
    expect(stopped).toEqual({ doneBytes: 800, updateBase: 800 });
    const p = updateProgress({
      doneBytes: stopped.doneBytes * 1e6,
      totalBytes: total * 1e6,
      base: stopped.updateBase! * 1e6,
    });
    expect([p.doneMb, p.totalMb, p.fraction]).toEqual([0, 13, 0]);
  });
  test("the start point never lies above what is on the phone", () => {
    expect(
      stoppedProgress({ doneBytes: 808, updateBase: 800, diskDoneBytes: 700 }),
    ).toEqual({ doneBytes: 700, updateBase: 700 });
  });
  test("keeps the last report when the phone could not be read", () => {
    expect(stoppedProgress({ doneBytes: 808, updateBase: 800 })).toEqual({
      doneBytes: 808,
      updateBase: 800,
    });
    expect(
      stoppedProgress({ doneBytes: 808, diskDoneBytes: Number.NaN }),
    ).toEqual({ doneBytes: 808, updateBase: undefined });
  });
});
