import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import {
  DEVICE_FOOD_SAFETY_NOTE,
  foodSafetyNote,
} from "../src/ideas/ideaSource";

const APP = "App line.";

describe("foodSafetyNote", () => {
  test("server ideas with a server note show the server note", () => {
    expect(foodSafetyNote("server", "Server line.", APP)).toBe("Server line.");
  });
  test("server ideas without a note show the app line", () => {
    expect(foodSafetyNote("server", undefined, APP)).toBe(APP);
    expect(foodSafetyNote("server", "", APP)).toBe(APP);
  });
  test("ideas from the phone show the full note", () => {
    expect(foodSafetyNote("device", undefined, APP)).toBe(
      DEVICE_FOOD_SAFETY_NOTE,
    );
    expect(DEVICE_FOOD_SAFETY_NOTE).toContain("not food safety");
    expect(DEVICE_FOOD_SAFETY_NOTE).toContain("mould");
  });
  test("the device note is the backend's note", () => {
    const backend = readFileSync(
      join(__dirname, "../../backend/app/services/recipes.py"),
      "utf8",
    );
    const literal = /FOOD_SAFETY_NOTE = \(([\s\S]*?)\n\)/.exec(backend)![1];
    const text = [...literal.matchAll(/"((?:[^"\\]|\\.)*)"/g)]
      .map((m) => m[1])
      .join("");
    expect(DEVICE_FOOD_SAFETY_NOTE).toBe(text);
  });
  test("sample ideas show the app line", () => {
    expect(foodSafetyNote("sample", "Server line.", APP)).toBe(APP);
    expect(foodSafetyNote(undefined, "Server line.", APP)).toBe(APP);
  });
});
