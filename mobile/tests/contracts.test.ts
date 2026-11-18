import { describe, expect, test } from "bun:test";
import {
  parseFacts,
  parseGuide,
  parseHealth,
  parseHistory,
  parseScan,
} from "../src/services";
import { stagesFor } from "../src/stages";
import { factsFixture, guideFixture, scanFixture } from "./fixtures";

describe("scan response contract", () => {
  test("preserves model provenance, independent dimensions and guide reference", () => {
    expect(parseScan(scanFixture())).toEqual(scanFixture());
  });

  test.each(Object.keys(scanFixture()))(
    "rejects missing required scan field %s",
    (key) => {
      const raw = { ...scanFixture() } as Record<string, unknown>;
      delete raw[key];
      expect(() => parseScan(raw)).toThrow();
    },
  );

  test.each([
    ["status", "success"],
    ["ripeness", "fresh"],
    ["visible_condition", "rotten"],
    ["observations", [true]],
    ["limitations", "Unknown firmness"],
    ["created_at", "not-a-date"],
    ["created_at", "2026-02-30T10:00:00Z"],
  ])("rejects malformed %s = %j", (key, value) => {
    expect(() =>
      parseScan({ ...scanFixture(), [key as string]: value }),
    ).toThrow();
  });

  test("does not convert contradictory assessed/unclear/unsupported output into an assessment", () => {
    for (const changes of [
      { produce: null },
      { ripeness: null, visible_condition: null },
      { status: "unclear" },
      { status: "unsupported", ripeness: null, visible_condition: null },
      {
        status: "unsupported",
        produce: null,
        ripeness: null,
        visible_condition: null,
      },
    ]) {
      expect(() => parseScan({ ...scanFixture(), ...changes })).toThrow();
    }
  });

  test("accepts explained partial results and both saved unknown statuses", () => {
    for (const dimension of ["ripeness", "visible_condition"]) {
      expect(
        parseScan({ ...scanFixture(), [dimension]: null })[
          dimension as "ripeness" | "visible_condition"
        ],
      ).toBeNull();
      for (const limitations of [[], [""], [" \t "]]) {
        expect(() =>
          parseScan({ ...scanFixture(), [dimension]: null, limitations }),
        ).toThrow();
      }
    }
    for (const status of ["unclear", "unsupported"]) {
      const raw = {
        ...scanFixture(),
        status,
        produce: status === "unsupported" ? null : "banana",
        ripeness: null,
        visible_condition: null,
        guide: null,
      };
      expect(parseScan(raw).status).toBe(status);
    }
  });

  test("accepts a model scan with ripeness set and condition not checked", () => {
    const parsed = parseScan({
      ...scanFixture(),
      produce: "tomato",
      ripeness: "unripe",
      visible_condition: null,
      limitations: ["Visible condition is not checked."],
    });
    expect(parsed.ripeness).toBe("unripe");
    expect(parsed.visible_condition).toBeNull();
  });

  test("lists each fruit's own ripeness stages", () => {
    expect(stagesFor("banana")).toHaveLength(4);
    expect(stagesFor("apple")).toEqual(["unripe", "turning", "ripe"]);
    expect(stagesFor("tomato")).toEqual(["unripe", "ripe"]);
    expect(stagesFor(null)).toHaveLength(4);
  });

  test("requires inference fields and valid model/mock combinations", () => {
    for (const key of ["mode", "model", "duration_ms"]) {
      const inference = { ...scanFixture().inference } as Record<
        string,
        unknown
      >;
      delete inference[key];
      expect(() => parseScan({ ...scanFixture(), inference })).toThrow();
    }
    for (const inference of [
      { mode: "mock", model: "qwen", duration_ms: 0 },
      { mode: "model", model: null, duration_ms: 0 },
      { mode: "model", model: "qwen", duration_ms: -1 },
      { mode: "model", model: "qwen", duration_ms: 1.5 },
      { mode: "model", model: "qwen", duration_ms: Number.NaN },
    ])
      expect(() => parseScan({ ...scanFixture(), inference })).toThrow();
    expect(
      parseScan({
        ...scanFixture(),
        inference: { mode: "mock", model: null, duration_ms: 0 },
      }).inference.mode,
    ).toBe("mock");
  });

  test("strips extra photo fields rather than returning them as trusted assessment data", () => {
    const raw = {
      ...scanFixture(),
      photoUri: "file:///private/photo.jpg",
      image_base64: "private-image-bytes",
    };
    expect(parseScan(raw)).toEqual(scanFixture());
  });

  test("accepts all supported produce types in scans, guides, and nutrition facts", () => {
    for (const produce of ["banana", "apple", "tomato"] as const) {
      expect(parseScan({ ...scanFixture(), produce }).produce).toBe(produce);
      expect(parseFacts({ ...factsFixture(), produce }).produce).toBe(produce);
      expect(parseGuide({ ...guideFixture(), produce }).produce).toBe(produce);
    }
  });
});

describe("history, guide and health response contracts", () => {
  test("checks page shape/counts and every returned scan", () => {
    const page = { items: [scanFixture()], total: 3, limit: 2, offset: 0 };
    expect(parseHistory(page)).toEqual(page);
    for (const changes of [
      { items: [{}] },
      { items: null },
      { total: 0 },
      { limit: 0 },
      { offset: -1 },
    ]) {
      expect(() => parseHistory({ ...page, ...changes })).toThrow();
    }
  });

  test("requires guide points and complete source attribution", () => {
    expect(parseGuide(guideFixture())).toEqual(guideFixture());
    for (const changes of [
      { points: [1] },
      { sources: [{}] },
      { title: undefined },
      { sources: [{ ...guideFixture().sources[0], url: "not-a-url" }] },
      {
        sources: [{ ...guideFixture().sources[0], accessed_at: "2026-02-30" }],
      },
    ]) {
      expect(() => parseGuide({ ...guideFixture(), ...changes })).toThrow();
    }
  });

  test("health reports backend mode without inventing inference readiness", () => {
    expect(parseHealth({ status: "ok", model_mode: "mock" })).toEqual({
      status: "ok",
      model_mode: "mock",
    });
    for (const raw of [
      { status: "ok" },
      { status: "ready", model_mode: "model" },
      { status: "ok", model_mode: "live" },
    ]) {
      expect(() => parseHealth(raw)).toThrow();
    }
  });
});

describe("nutrition response contract", () => {
  test.each(["live", "cached", "stale"] as const)(
    "retains values and original timestamps for %s",
    (status) => {
      const raw = { ...factsFixture(), status };
      expect(parseFacts(raw)).toEqual(raw);
    },
  );

  test("unavailable keeps source and has no numbers/update times", () => {
    const unavailable = {
      ...factsFixture(),
      status: "unavailable",
      nutrients: null,
      fetched_at: null,
      expires_at: null,
    };
    expect(parseFacts(unavailable)).toEqual(unavailable);
    expect(() =>
      parseFacts({ ...unavailable, nutrients: factsFixture().nutrients }),
    ).toThrow();
    expect(() =>
      parseFacts({ ...unavailable, fetched_at: undefined }),
    ).toThrow();
  });

  test.each(Object.keys(factsFixture().nutrients!))(
    "does not replace missing nutrient %s with zero",
    (key) => {
      const nutrients = { ...factsFixture().nutrients } as Record<
        string,
        unknown
      >;
      delete nutrients[key];
      expect(() => parseFacts({ ...factsFixture(), nutrients })).toThrow();
    },
  );

  test.each([
    ["negative", -1],
    ["NaN", Number.NaN],
    ["infinity", Number.POSITIVE_INFINITY],
    ["numeric string", "96"],
    ["boolean", true],
  ])("rejects %s nutrient", (_label, energy_kcal) => {
    expect(() =>
      parseFacts({
        ...factsFixture(),
        nutrients: { ...factsFixture().nutrients, energy_kcal },
      }),
    ).toThrow();
  });

  test("requires normalized basis, source and strictly later expiry", () => {
    for (const changes of [
      { basis_g: 1 },
      { source: undefined },
      { source: { provider: "fruityvice" } },
      { expires_at: factsFixture().fetched_at },
    ]) {
      expect(() => parseFacts({ ...factsFixture(), ...changes })).toThrow();
    }
  });
});
