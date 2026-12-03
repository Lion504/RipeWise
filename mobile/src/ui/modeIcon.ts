import type { AppMode } from "../types";

/**
 * The icon in front of a mode's name. On-device AI always has the `ai` mark;
 * the other modes keep the icon (or none) the place already shows.
 */
export function modeIcon<T extends string | null>(
  mode: AppMode,
  fallback: T,
): "ai" | T {
  return mode === "phone" ? "ai" : fallback;
}
