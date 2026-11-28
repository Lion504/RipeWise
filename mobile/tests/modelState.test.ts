import { describe, expect, test } from "bun:test";
import {
  modelUsable,
  scanCardState,
  scanModelLabel,
  shouldUseSample,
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
