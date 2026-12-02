// Background ribbons: three curved bands drawn as thick round-capped strokes in
// a 390 x 844 box. This file holds the values and the list of strokes to draw;
// backdrop.tsx draws them. The second half works out the copy of the background
// that a glass piece paints behind itself (glass.tsx draws it). The values and
// the geometry are checked in tests/ribbons.test.ts.
export type RibbonName = "top" | "middle" | "bottom";
/** "home" is the striped version with hairlines; "calm" is the quiet one. */
export type RibbonVariant = "home" | "calm";
export type RibbonScheme = "light" | "dark";

type PerRibbon<T> = Record<RibbonName, T>;

export type RibbonColours = {
  home: PerRibbon<readonly string[]>;
  calm: PerRibbon<readonly string[]>;
  hairline: string;
  hairlineOpacity: PerRibbon<number>;
};

export type RibbonStroke = {
  d: string;
  width: number;
  color: string;
  opacity: number;
  /** Vertical move of the whole path, in box units (negative is up). */
  dy: number;
};

/** The design frame the paths are drawn in. */
export const RIBBON_BOX = { width: 390, height: 844 } as const;

export const RIBBON_PATHS: PerRibbon<string> = {
  top: "M480 96C372 126 366 282 232 294S58 406-90 388",
  middle: "M480 236C330 246 384 430 222 452S96 604-90 606",
  bottom: "M480 590C356 566 342 716 212 728S66 850-90 832",
};

/** Drawing order of the ribbons; inside one ribbon the widest band is first. */
export const RIBBON_ORDER: readonly RibbonName[] = ["top", "middle", "bottom"];

export const BAND_WIDTHS: Record<
  RibbonVariant,
  PerRibbon<readonly number[]>
> = {
  home: {
    top: [118, 74, 30],
    middle: [196, 150, 96, 40],
    bottom: [170, 124, 76, 26],
  },
  calm: {
    top: [118, 58],
    middle: [196, 130, 54],
    bottom: [170, 112, 48],
  },
};

export const STRIPED_COLOURS: Record<
  RibbonScheme,
  PerRibbon<readonly string[]>
> = {
  light: {
    top: ["#D3F1CC", "#94DB95", "#5CC474"],
    middle: ["#F9D0C6", "#F28570", "#E9604F", "#F7A24E"],
    bottom: ["#FFF1B6", "#FBDD63", "#F4C734", "#FFE994"],
  },
  dark: {
    top: ["#0F2B22", "#17493A", "#1F6B52"],
    middle: ["#10301F", "#1B5A36", "#2A8A52", "#3FAE70"],
    bottom: ["#2E2A10", "#5A4E16", "#8A741C", "#B89A2A"],
  },
};

/** Calm colours are the striped ones mixed toward this colour by this amount. */
export const CALM_MIX: Record<
  RibbonScheme,
  { toward: string; amount: number }
> = {
  light: { toward: "#FFFFFF", amount: 0.5 },
  dark: { toward: "#0A0C0B", amount: 0.45 },
};

/** Blur of the whole calm layer. */
export const CALM_BLUR = 2.5;

export const HAIRLINE_WIDTH = 2;
export const HAIRLINE_COLOUR = "#FFFFFF";
/** Each hairline is one ribbon path moved up (negative) or down, in this order. */
export const HAIRLINES: readonly { ribbon: RibbonName; dy: number }[] = [
  { ribbon: "middle", dy: -86 },
  { ribbon: "bottom", dy: -72 },
  { ribbon: "top", dy: 50 },
];
export const HAIRLINE_OPACITY: Record<RibbonScheme, PerRibbon<number>> = {
  light: { middle: 0.85, bottom: 0.85, top: 0.8 },
  dark: { middle: 0.22, bottom: 0.22, top: 0.2 },
};

/** Mixes "#RRGGBB" toward another "#RRGGBB"; amount 0 keeps it, 1 replaces it. */
export function mix(colour: string, toward: string, amount: number): string {
  const t = Math.min(1, Math.max(0, amount));
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return (
    "#" +
    [1, 3, 5]
      .map((i) => {
        const from = channel(colour, i);
        const value = Math.round(from + (channel(toward, i) - from) * t);
        return value.toString(16).padStart(2, "0");
      })
      .join("")
      .toUpperCase()
  );
}

function calmColours(scheme: RibbonScheme): PerRibbon<readonly string[]> {
  const { toward, amount } = CALM_MIX[scheme];
  // One colour per calm band: the first 2, 3 and 3 of the striped colours.
  const derive = (name: RibbonName) =>
    STRIPED_COLOURS[scheme][name]
      .slice(0, BAND_WIDTHS.calm[name].length)
      .map((colour) => mix(colour, toward, amount));
  return {
    top: derive("top"),
    middle: derive("middle"),
    bottom: derive("bottom"),
  };
}

function coloursFor(scheme: RibbonScheme): RibbonColours {
  return {
    home: STRIPED_COLOURS[scheme],
    calm: calmColours(scheme),
    hairline: HAIRLINE_COLOUR,
    hairlineOpacity: HAIRLINE_OPACITY[scheme],
  };
}

/** Ribbon colours of each theme; the palettes in theme.tsx carry these. */
export const RIBBON_COLOURS: Record<RibbonScheme, RibbonColours> = {
  light: coloursFor("light"),
  dark: coloursFor("dark"),
};

/**
 * The strokes to draw, in drawing order, for one variant and one theme's
 * colours: every band of the top, middle and bottom ribbon (widest first),
 * then, for "home" only, the three hairlines.
 */
export function ribbonStrokes(
  variant: RibbonVariant,
  colours: RibbonColours,
): RibbonStroke[] {
  const strokes: RibbonStroke[] = [];
  for (const name of RIBBON_ORDER) {
    const bandColours = colours[variant][name];
    BAND_WIDTHS[variant][name].forEach((width, i) => {
      const color = bandColours[i];
      if (color)
        strokes.push({
          d: RIBBON_PATHS[name],
          width,
          color,
          opacity: 1,
          dy: 0,
        });
    });
  }
  if (variant === "home")
    for (const line of HAIRLINES)
      strokes.push({
        d: RIBBON_PATHS[line.ribbon],
        width: HAIRLINE_WIDTH,
        color: colours.hairline,
        opacity: colours.hairlineOpacity[line.ribbon],
        dy: line.dy,
      });
  return strokes;
}

// ---------------------------------------------------------------------------
// The painted copy behind a glass piece.
//
// There is no real see-through blur, so a glass piece draws its own blurred
// copy of the page background exactly where the real one is. The background
// is fixed to the screen, so the piece only needs its own rectangle and the
// rectangle of the background to find the matching part.
//
// The blur is not an SVG filter: on Android react-native-svg reads
// stdDeviation as raw pixels and caps the blur radius at 25 of them (about
// 3.5 dp on a 3x screen), far less than the design asks for. Each band is
// drawn instead as a stack of see-through strokes of growing width, which
// gives the same soft edge on every platform and at every pixel density.

export type Box = { x: number; y: number; width: number; height: number };

/** The glow layer of the page background: a box stretched over the screen. */
export const GLOW_BOX = 100;
/** Blur of the painted copy, in dp. */
export const GLASS_BLUR = 12;
/** Strokes drawn for one full-strength band of the painted copy. */
export const SOFT_STEPS = 10;
/** The painted copy is a little more saturated than the background. */
export const GLASS_SATURATION = 1.15;

export type PaintedPlacement = {
  /** A ribbon box point (bx, by) is drawn at (x + bx * scale, y + by * scale). */
  scale: number;
  x: number;
  y: number;
  /** A glow box point is drawn at (glowX + gx * glowScaleX, glowY + gy * glowScaleY). */
  glowScaleX: number;
  glowScaleY: number;
  glowX: number;
  glowY: number;
  /** The part of the ribbon box that lies behind the piece. */
  area: Box;
};

/**
 * Where a glass piece draws the page background so that its copy lines up
 * with the real one. `frame` is the rectangle of the page background and
 * `piece` the rectangle of the glass piece, both in window coordinates; the
 * result is in the piece's own coordinates (its top-left corner is 0, 0).
 * The ribbon box covers the frame like `xMidYMid slice`; the glow box is
 * stretched over it.
 */
export function paintedPlacement(frame: Box, piece: Box): PaintedPlacement {
  const scale = Math.max(
    frame.width / RIBBON_BOX.width,
    frame.height / RIBBON_BOX.height,
  );
  const left = frame.x + (frame.width - RIBBON_BOX.width * scale) / 2;
  const top = frame.y + (frame.height - RIBBON_BOX.height * scale) / 2;
  return {
    scale,
    x: left - piece.x,
    y: top - piece.y,
    glowScaleX: frame.width / GLOW_BOX,
    glowScaleY: frame.height / GLOW_BOX,
    glowX: frame.x - piece.x,
    glowY: frame.y - piece.y,
    area: {
      x: (piece.x - left) / scale,
      y: (piece.y - top) / scale,
      width: piece.width / scale,
      height: piece.height / scale,
    },
  };
}

type Point = { x: number; y: number };
const pointCache = new Map<string, Point[]>();

/**
 * Points along a ribbon path, `perCurve` for each curve after the start
 * point. Reads the absolute M, C and S commands the ribbon paths use.
 */
export function ribbonPoints(d: string, perCurve = 24): Point[] {
  const key = `${perCurve}:${d}`;
  const cached = pointCache.get(key);
  if (cached) return cached;
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+/g) ?? [];
  const points: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  let lastControl: Point = at;
  let i = 0;
  const read = (): Point => {
    const x = Number(tokens[i]);
    const y = Number(tokens[i + 1]);
    i += 2;
    return { x, y };
  };
  while (i < tokens.length) {
    const command = tokens[i];
    i += 1;
    if (command === "M") {
      at = read();
      lastControl = at;
      points.push(at);
    } else if (command === "C" || command === "S") {
      // S continues smoothly: its first control point mirrors the last one.
      const first =
        command === "C"
          ? read()
          : { x: 2 * at.x - lastControl.x, y: 2 * at.y - lastControl.y };
      const second = read();
      const end = read();
      for (let step = 1; step <= perCurve; step += 1) {
        const t = step / perCurve;
        const u = 1 - t;
        const a = u * u * u;
        const b = 3 * u * u * t;
        const c = 3 * u * t * t;
        const e = t * t * t;
        points.push({
          x: a * at.x + b * first.x + c * second.x + e * end.x,
          y: a * at.y + b * first.y + c * second.y + e * end.y,
        });
      }
      lastControl = second;
      at = end;
    } else break;
  }
  pointCache.set(key, points);
  return points;
}

/** Room for the gaps between the sampled points of a path, in box units. */
const SAMPLE_SLACK = 10;

/**
 * The strokes that come within `reach` box units of an area of the ribbon
 * box, in the same order. A glass piece only draws these.
 */
export function strokesNear(
  strokes: readonly RibbonStroke[],
  area: Box,
  reach = 0,
): RibbonStroke[] {
  return strokes.filter((stroke) => {
    const limit = stroke.width / 2 + reach + SAMPLE_SLACK;
    return ribbonPoints(stroke.d).some((point) => {
      const y = point.y + stroke.dy;
      const dx = Math.max(area.x - point.x, 0, point.x - area.x - area.width);
      const dy = Math.max(area.y - y, 0, y - area.y - area.height);
      return dx * dx + dy * dy <= limit * limit;
    });
  });
}

/** Share of a bell curve below z (Abramowitz and Stegun 7.1.26). */
function bellBelow(z: number): number {
  const t = 1 / (1 + (0.3275911 * Math.abs(z)) / Math.SQRT2);
  const tail =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
    t *
    Math.exp((-z * z) / 2);
  return z >= 0 ? 1 - tail / 2 : tail / 2;
}

/** Blurred strokes fainter than this are left out. */
const SOFT_MIN = 0.02;

/**
 * Replaces each stroke by a stack of see-through strokes, widest first, that
 * together look like the stroke blurred by `sigma` (a Gaussian blur, in the
 * same units as the widths). A full-strength band becomes `steps` strokes; a
 * band so thin that the blur mostly washes it out becomes fewer, or none.
 */
export function softStrokes(
  strokes: readonly RibbonStroke[],
  sigma: number,
  steps = SOFT_STEPS,
): RibbonStroke[] {
  if (!(sigma > 0) || steps < 1) return [...strokes];
  const soft: RibbonStroke[] = [];
  for (const stroke of strokes) {
    const half = stroke.width / 2;
    // Strength of the blurred band at a distance from its centre line.
    const strength = (distance: number) =>
      bellBelow((half - distance) / sigma) -
      bellBelow((-half - distance) / sigma);
    const peak = strength(0);
    if (peak * stroke.opacity < SOFT_MIN) continue;
    const count = Math.max(1, Math.round(steps * peak));
    let reached = 0;
    for (let step = 1; step <= count; step += 1) {
      // The strength falls with distance: find where it passes this level.
      const level = (peak * (step - 0.5)) / count;
      let near = 0;
      let far = half + 6 * sigma;
      for (let i = 0; i < 40; i += 1) {
        const middle = (near + far) / 2;
        if (strength(middle) > level) near = middle;
        else far = middle;
      }
      // Strokes lie on top of each other, so each adds what is still missing.
      const next = (peak * step) / count;
      const alpha = next >= 1 ? 1 : 1 - (1 - next) / (1 - reached);
      reached = next;
      soft.push({
        ...stroke,
        width: Math.round((near + far) * 100) / 100,
        opacity: Math.round(alpha * stroke.opacity * 1000) / 1000,
      });
    }
  }
  return soft;
}

/** Moves "#RRGGBB" away from its own grey; amount 1 keeps it, 0 gives grey. */
export function saturate(colour: string, amount: number): string {
  const channels = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
  const [r = 0, g = 0, b = 0] = channels;
  const grey = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return (
    "#" +
    channels
      .map((value) => {
        const moved = Math.round(grey + (value - grey) * amount);
        return Math.min(255, Math.max(0, moved)).toString(16).padStart(2, "0");
      })
      .join("")
      .toUpperCase()
  );
}

/**
 * The blurred, slightly more saturated strokes a glass piece paints behind
 * itself: only the ones that reach the piece's area of the ribbon box.
 */
export function frostedStrokes(
  strokes: readonly RibbonStroke[],
  area: Box,
  sigma: number,
): RibbonStroke[] {
  return softStrokes(strokesNear(strokes, area, 3 * sigma), sigma).map(
    (stroke) => ({
      ...stroke,
      color: saturate(stroke.color, GLASS_SATURATION),
    }),
  );
}
