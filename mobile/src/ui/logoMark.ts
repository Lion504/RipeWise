// The RipeWise mark: a ring whose colour ripens from green to red as it goes
// round, a faint full ring behind it, and a leaf, in a 48 x 48 box. Kept free
// of React Native imports so that the in-app logo image and the script that
// renders the icon files (scripts/render-icons.js) draw the same shape.
export const LOGO_MARK = {
  box: 48,
  ring: { cx: 24, cy: 27, r: 11, width: 5.6 },
  /** The main arc: from 12 o'clock, clockwise, this many degrees. */
  arcSpan: 250,
  /** Opacity of the full ring behind the arc. */
  ghostOpacity: 0.2,
  /** The colour run, unripe to ripe. */
  colours: ["#43B465", "#A9D24A", "#F6C733", "#F59A45", "#E8574A"],
  leaf: "M24.4 13.2c0-5.6 3.3-8.9 8.9-8.9 0 5.6-3.3 8.9-8.9 8.9z",
  leafColour: "#267447",
  /** A square around the ring and the leaf, with a little air. */
  bounds: { x: 5, y: 3.5, width: 38, height: 38 },
} as const;

export type ArcSegment = {
  /** Angles in degrees, clockwise from 12 o'clock. */
  from: number;
  to: number;
  d: string;
  colour: string;
};

const hex = (c: string) =>
  [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));

/** The colour `t` (0 to 1) of the way along a run of stops, blended smoothly. */
export function colourAt(stops: readonly string[], t: number): string {
  const n = stops.length - 1;
  const x = Math.min(Math.max(t, 0), 1) * n;
  const i = Math.min(Math.floor(x), n - 1);
  const f = x - i;
  const a = hex(stops[i]!);
  const b = hex(stops[i + 1]!);
  return (
    "#" +
    a
      .map((v, k) =>
        Math.round(v + (b[k]! - v) * f)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}

/** The point on the mark's ring at `angle` degrees clockwise from the top. */
export function ringPoint(angle: number): { x: number; y: number } {
  const { cx, cy, r } = LOGO_MARK.ring;
  const a = (angle * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}

const f3 = (v: number) => v.toFixed(3);

/**
 * `span` degrees of the ring from the top, as `n` short arcs, each one solid
 * colour taken from `stops` at its middle. All but the last overlap the next
 * a little so no seam shows.
 */
export function arcSegments(
  n: number,
  span: number = LOGO_MARK.arcSpan,
  stops: readonly string[] = LOGO_MARK.colours,
): ArcSegment[] {
  const { r } = LOGO_MARK.ring;
  const out: ArcSegment[] = [];
  for (let i = 0; i < n; i++) {
    const from = (span * i) / n;
    const to = (span * (i + 1)) / n + (i < n - 1 ? 0.9 : 0);
    const p0 = ringPoint(from);
    const p1 = ringPoint(to);
    out.push({
      from,
      to,
      d: `M${f3(p0.x)} ${f3(p0.y)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${f3(p1.x)} ${f3(p1.y)}`,
      colour: colourAt(stops, (i + 0.5) / n),
    });
  }
  return out;
}

function arcMarkup(
  segments: ArcSegment[],
  span: number,
  stops: readonly string[],
  solid?: string,
) {
  const { ring } = LOGO_MARK;
  const paths = segments
    .map(
      (s) =>
        `<path d="${s.d}" fill="none" stroke="${solid ?? s.colour}" stroke-width="${ring.width}"/>`,
    )
    .join("");
  // Round ends: a disc at each end in that end's colour.
  const caps = [0, span]
    .map((angle, k) => {
      const p = ringPoint(angle);
      return `<circle cx="${f3(p.x)}" cy="${f3(p.y)}" r="${ring.width / 2}" fill="${solid ?? colourAt(stops, k)}"/>`;
    })
    .join("");
  return paths + caps;
}

/**
 * The looks of the mark: `light` for white or pale surfaces, `dark` for dark
 * tiles (a lighter leaf, a slightly stronger ghost ring), and `mono` for the
 * Android themed icon, one colour whose alpha the launcher uses.
 */
export type LogoVariant = "light" | "dark" | "mono";

export const LOGO_VARIANTS: Record<
  LogoVariant,
  { ghostOpacity: number; leaf: string; solid?: string }
> = {
  light: { ghostOpacity: LOGO_MARK.ghostOpacity, leaf: LOGO_MARK.leafColour },
  dark: { ghostOpacity: 0.28, leaf: "#5FCB8A" },
  mono: { ghostOpacity: 0.35, leaf: "#FFFFFF", solid: "#FFFFFF" },
};

/**
 * The whole mark as SVG markup (faint full ring, ripening arc, leaf) on a
 * transparent ground, cropped to its bounds and `size` px wide and tall.
 */
export function logoMarkSvg(
  size: number,
  variant: LogoVariant = "light",
  segments = 72,
): string {
  const { bounds: b, colours, arcSpan, leaf } = LOGO_MARK;
  const v = LOGO_VARIANTS[variant];
  // The ghost ring goes once round and comes back to the first colour.
  const ghostStops = [...colours, colours[0]];
  const ghost = arcMarkup(
    arcSegments(segments * 2, 359.9, ghostStops),
    359.9,
    ghostStops,
    v.solid,
  );
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${b.x} ${b.y} ${b.width} ${b.height}">` +
    `<g opacity="${v.ghostOpacity}">${ghost}</g>` +
    arcMarkup(arcSegments(segments), arcSpan, colours, v.solid) +
    `<path d="${leaf}" fill="${v.leaf}"/>` +
    `</svg>`
  );
}
