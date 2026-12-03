import { describe, expect, test } from "bun:test";
import appJson from "../app.json";

type SplashOptions = {
  backgroundColor: string;
  dark: { backgroundColor: string };
};

function splash(): SplashOptions {
  const plugins = appJson.expo.plugins as unknown[];
  const entry = plugins.find(
    (p) => Array.isArray(p) && p[0] === "expo-splash-screen",
  ) as [string, SplashOptions];
  return entry[1];
}

describe("app.json colours", () => {
  test("the light start screen is pale green", () => {
    expect(splash().backgroundColor).toBe("#F5F9F3");
  });

  test("the dark start screen is dark, not white", () => {
    expect(splash().dark.backgroundColor).toBe("#0A0C0B");
  });

  test("the adaptive icon background is white", () => {
    expect(appJson.expo.android.adaptiveIcon.backgroundColor).toBe("#FFFFFF");
  });
});
