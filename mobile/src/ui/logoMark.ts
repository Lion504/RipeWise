// The RipeWise mark: a pale ring, a partial ring on top of it and a leaf, in a
// 48 x 48 box. Kept free of React Native imports so that the in-app logo
// (logo.tsx) and the script that renders the icon files
// (scripts/render-icons.js) draw the same shape.
export const LOGO_MARK = {
  box: 48,
  ring: { cx: 24, cy: 27, r: 11, width: 4.5 },
  /** The partial ring: this much of the circle is drawn, from the top. */
  arc: { dash: [48, 100] as const, rotate: -90 },
  leaf: "M24 14c0-5 3-8 8-8 0 5-3 8-8 8z",
  /** The part of the box the mark covers, with a little air around it. */
  bounds: { x: 6, y: 4, width: 36, height: 38 },
} as const;

/** The mark as SVG markup, cropped to its bounds and `size` px wide and tall. */
export function logoMarkSvg(
  size: number,
  colours: { main: string; pale: string; paleOpacity: number },
): string {
  const { ring, arc, leaf, bounds: b } = LOGO_MARK;
  const circle = `cx="${ring.cx}" cy="${ring.cy}" r="${ring.r}" stroke-width="${ring.width}" fill="none"`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${b.x} ${b.y} ${b.width} ${b.height}">` +
    `<circle ${circle} stroke="${colours.pale}" opacity="${colours.paleOpacity}"/>` +
    `<circle ${circle} stroke="${colours.main}" stroke-linecap="round" stroke-dasharray="${arc.dash.join(" ")}" transform="rotate(${arc.rotate} ${ring.cx} ${ring.cy})"/>` +
    `<path d="${leaf}" fill="${colours.main}"/>` +
    `</svg>`
  );
}
