import { describe, expect, test } from "bun:test";
import { rgba, uprightGradient } from "../src/ui/glassFill";

describe("glass fill strings", () => {
  test("a tint becomes an rgba colour", () => {
    expect(rgba({ color: "#FFFFFF", opacity: 0.74 })).toBe(
      "rgba(255, 255, 255, 0.74)",
    );
    expect(rgba({ color: "#1F3A2B", opacity: 0.07 })).toBe(
      "rgba(31, 58, 43, 0.07)",
    );
    expect(rgba({ color: "#000000", opacity: 0 })).toBe("rgba(0, 0, 0, 0)");
  });

  test("milky glass runs from white 0.74 down to white 0.58", () => {
    expect(
      uprightGradient(
        { color: "#FFFFFF", opacity: 0.74 },
        { color: "#FFFFFF", opacity: 0.58 },
      ),
    ).toBe(
      "linear-gradient(to bottom, rgba(255, 255, 255, 0.74), rgba(255, 255, 255, 0.58))",
    );
  });

  // The hex values in the theme palettes, checked against the design values.
  test("the green tint of the Result card matches the design in light", () => {
    expect(
      uprightGradient(
        { color: "#E2F4DA", opacity: 0.8 },
        { color: "#CEECC4", opacity: 0.62 },
      ),
    ).toBe(
      "linear-gradient(to bottom, rgba(226, 244, 218, 0.8), rgba(206, 236, 196, 0.62))",
    );
  });

  test("the green tint of the Result card matches the design in dark", () => {
    expect(
      uprightGradient(
        { color: "#469668", opacity: 0.34 },
        { color: "#2C6848", opacity: 0.24 },
      ),
    ).toBe(
      "linear-gradient(to bottom, rgba(70, 150, 104, 0.34), rgba(44, 104, 72, 0.24))",
    );
  });
});
