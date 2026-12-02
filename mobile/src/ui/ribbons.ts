// Background ribbons: three curved bands drawn as thick round-capped strokes in
// a 390 x 844 box. This file holds the values and the list of strokes to draw;
// backdrop.tsx draws them. The values are checked in tests/ribbons.test.ts.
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
