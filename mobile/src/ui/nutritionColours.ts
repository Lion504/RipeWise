// Colours for the nutrition ring and bars. They are checked against the row
// tracks in tests/nutritionColours.test.ts; the ring itself sits on the glass
// card, whose background is the page behind it and is not checked. Dark colours
// keep the 3:1 and pair rules; the light colours are fresh mid-tones chosen by
// the product owner (not near-black, three distinct hues).
export type MacroKey = "carbs" | "protein" | "fat";

export const MACRO_COLOURS: Record<
  "light" | "dark",
  Record<MacroKey, string>
> = {
  light: { carbs: "#2E8B57", protein: "#F2C230", fat: "#E6733A" },
  dark: { carbs: "#2AA65F", protein: "#FFFEEA", fat: "#2D6CD6" },
};

// Row tracks.
export const ROW_BACKGROUNDS = {
  light: ["#E8EFE5", "#E4F3DE", "#FFFFFF"],
  dark: ["#222725", "#1A1F1C", "#151817"],
} as const;

export function luminance(hex: string): number {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
