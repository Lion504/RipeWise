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
  dark: { carbs: "#2AA65F", protein: "#FFFEEA", fat: "#2F70DC" },
};

// What the bar track looks like on screen. The track is translucent (ink 0.10
// in light, white 0.12 in dark) over the glass card, so these are the track
// blended over the bare page, over the bottom of the card and over its top.
// Light: canvas #F5F9F3, card white 0.58 and 0.74 over it. Dark: canvas
// #0A0C0B, card white 0.05 and 0.11 over it.
export const ROW_BACKGROUNDS = {
  light: ["#E0E6DF", "#E5E9E5", "#E6EAE7"],
  dark: ["#272928", "#323433", "#3F4140"],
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
