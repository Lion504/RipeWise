/** One sweep of light, then a rest, then again. */
export const SHINE_PERIOD_MS = 3000;
export const SHINE_SWEEP_MS = 900;
/** Where in one loop (0..1) the sweep ends; the rest fills the remainder. */
export const SHINE_SWEEP_END = SHINE_SWEEP_MS / SHINE_PERIOD_MS;
/** The band is this share of the label's width. */
export const SHINE_WINDOW_SHARE = 0.28;

/**
 * Three windows stacked on one centre, each narrower and lit by its own share,
 * so the band's edges fade instead of ending hard.
 */
const LAYERS = [
  { share: 1, alpha: 0.4 },
  { share: 0.66, alpha: 0.45 },
  { share: 0.33, alpha: 0.55 },
] as const;

export type ShineLayer = {
  /** Width of this clipping window. */
  width: number;
  /** Left edge of the window inside the band. */
  offset: number;
  /** Opacity of the window. */
  alpha: number;
};

export type ShineGeometry = {
  /** Width of the whole band (its widest window). */
  windowWidth: number;
  /** translateX of the band when the sweep starts and when it ends. */
  from: number;
  to: number;
  layers: ShineLayer[];
};

/** Size and travel of the band for a label `labelWidth` wide. */
export function shineGeometry(labelWidth: number): ShineGeometry {
  const label = Math.max(0, labelWidth);
  const windowWidth = Math.max(6, Math.round(label * SHINE_WINDOW_SHARE));
  const layers = LAYERS.map((layer) => {
    const width = Math.max(2, Math.round(windowWidth * layer.share));
    return {
      width,
      offset: (windowWidth - width) / 2,
      alpha: layer.alpha,
    };
  });
  return { windowWidth, from: -windowWidth, to: label, layers };
}

/**
 * translateX of the lit text inside a window whose left edge sits `offset`
 * from the band, as the band moves from `from` to `to`: the exact opposite, so
 * the lit letters stay over the base letters.
 */
export function counterRange(
  from: number,
  to: number,
  offset: number,
): [number, number] {
  return [-(from + offset), -(to + offset)];
}
