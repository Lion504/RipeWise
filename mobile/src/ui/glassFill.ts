import type { Tint } from "./theme";

// Colour strings for glass fills. No React Native imports, so tests can run
// this file directly.

/** A tint as a colour string, e.g. "rgba(255, 255, 255, 0.74)". */
export function rgba(tint: Tint): string {
  const hex = tint.color.replace("#", "");
  const n = parseInt(hex, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${tint.opacity})`;
}

/**
 * A top-to-bottom gradient between two tints, written as a CSS background
 * image. React Native and the browser both read this form.
 */
export function uprightGradient(top: Tint, bottom: Tint): string {
  return `linear-gradient(to bottom, ${rgba(top)}, ${rgba(bottom)})`;
}
