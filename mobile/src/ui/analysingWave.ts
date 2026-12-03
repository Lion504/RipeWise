/**
 * Geometry and timings of the "wave of light" shown over the photo while it is
 * analysed: a still grid of points, and a tilted band that sweeps across and
 * lights the points inside it. All values are dp and ms. No React Native
 * imports, so the maths can be tested on its own.
 */

/** The 20% dark dim over the photo. */
export const DIM_COLOUR = "rgba(8,20,12,0.2)";

/** Distance between two points of the grid, both ways. */
export const GRID_STEP = 18;
/** A point outside the band. */
export const POINT_RADIUS = 1.3;
export const POINT_OPACITY = 0.28;
/** A point inside the band: fully white. */
export const LIT_RADIUS = 2.6;

/** One sweep across the photo. */
export const WAVE_PERIOD_MS = 2600;
/**
 * The band leans like a forward slash, this far from upright (the design's
 * 115 degree gradient runs across it).
 */
export const WAVE_TILT_DEG = 25;
/** The lit band is this share of the photo's width. */
export const BAND_SHARE = 0.25;
/** The mint wash under the lit points, at its strongest. */
export const WASH_RGB = "160,255,200";
export const WASH_ALPHA = 0.22;
/** The wash fades out in this many steps on each side of the band. */
export const WASH_STEPS = 4;

/** The chips at the top of the photo, and when each one pops in. */
export const CHIPS = [
  { label: "Colour", dot: "#F2C230", at: 600 },
  { label: "Surface", dot: "#C99A2E", at: 2000 },
  { label: "Shape", dot: "#7BD79A", at: 3400 },
] as const;
/** A chip pops in over this long, with a small overshoot. */
export const CHIP_POP_MS = 400;
export const CHIP_POP_CURVE = [0.3, 1.4, 0.5, 1] as const;

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

/**
 * Where the points sit along one side: GRID_STEP apart and centred, with at
 * least half a step between the edge and the first point (15 on a 318 photo).
 */
export function gridAxis(size: number): number[] {
  if (!(size >= GRID_STEP)) return [];
  const count = Math.floor(size / GRID_STEP);
  const start = (size - (count - 1) * GRID_STEP) / 2;
  return Array.from({ length: count }, (_, i) => round2(start + i * GRID_STEP));
}

/** Every point of the grid, row by row. */
export function gridPoints(
  width: number,
  height: number,
): { x: number; y: number }[] {
  const xs = gridAxis(width);
  return gridAxis(height).flatMap((y) => xs.map((x) => ({ x, y })));
}

/** The whole grid as one SVG path: a small circle at every point. */
export function gridPath(width: number, height: number, radius: number) {
  const r = round2(radius);
  const d = round2(radius * 2);
  return gridPoints(width, height)
    .map(
      ({ x, y }) =>
        `M${round2(x - r)} ${y}a${r} ${r} 0 1 0 ${d} 0a${r} ${r} 0 1 0 ${-d} 0z`,
    )
    .join("");
}

export type WashLayer = {
  width: number;
  /** Alpha of this layer alone; the layers are stacked. */
  alpha: number;
};

/**
 * The mint wash as stacked strips, widest first. Together they reach
 * WASH_ALPHA over the band and fade out in equal steps over half a band on
 * each side, so the band has no hard edge of its own.
 */
export function washLayers(band: number): WashLayer[] {
  const layers: WashLayer[] = [];
  let under = 0;
  for (let step = 1; step <= WASH_STEPS; step += 1) {
    const target = (WASH_ALPHA * step) / WASH_STEPS;
    const spread = (WASH_STEPS - step) / (WASH_STEPS - 1);
    layers.push({
      width: round2(band * (1 + spread)),
      alpha: 1 - (1 - target) / (1 - under),
    });
    under = target;
  }
  return layers;
}

export type WaveGeometry = {
  /**
   * Side of the tilted square the band moves in. It is centred on the photo
   * and tall enough for the band to cross the whole photo at any position.
   */
  side: number;
  /** Width of the band in which the points are lit. */
  band: number;
  /** Width of the wash, soft edges included. */
  wash: number;
  /**
   * Where the band's centre is at the start and at the end of one sweep,
   * measured from the photo's centre along the tilted axis. At both ends the
   * wash is just outside the photo.
   */
  from: number;
  to: number;
};

/** Sizes and travel of the band for a photo of the given size. */
export function waveGeometry(width: number, height: number): WaveGeometry {
  const tilt = (WAVE_TILT_DEG * Math.PI) / 180;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const band = Math.round(width * BAND_SHARE);
  const wash = washLayers(band)[0]?.width ?? band;
  // The photo's extent along the band and across it.
  const along = width * sin + height * cos;
  const across = width * cos + height * sin;
  const reach = Math.ceil((across + wash) / 2);
  return {
    side: Math.ceil(Math.max(along, width, height)),
    band,
    wash,
    from: -reach,
    to: reach,
  };
}
