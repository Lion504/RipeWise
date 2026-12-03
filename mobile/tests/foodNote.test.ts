import { describe, expect, test } from "bun:test";
import { foodSafetyNote } from "../src/ideas/ideaSource";

const APP = "App line.";

describe("foodSafetyNote", () => {
  test("live with a server note shows the server note", () => {
    expect(foodSafetyNote(true, "Server line.", APP)).toBe("Server line.");
  });
  test("live without a note shows the app line", () => {
    expect(foodSafetyNote(true, undefined, APP)).toBe(APP);
    expect(foodSafetyNote(true, "", APP)).toBe(APP);
  });
  test("not live shows the app line", () => {
    expect(foodSafetyNote(false, "Server line.", APP)).toBe(APP);
    expect(foodSafetyNote(undefined, "Server line.", APP)).toBe(APP);
  });
});
