import { describe, expect, test } from "bun:test";
import {
  modelUsable,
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
