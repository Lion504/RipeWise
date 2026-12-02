// Renders the app icon into the files in assets: frosted green glass with the
// RipeWise mark on it, like the logo inside the app. The glass is the whole
// icon, to its edge; the dark theme's ribbons are only seen through it.
//
//   icon.png                 the whole icon, square
//   adaptive-background.png  Android: the glass, larger than the icon
//   adaptive-foreground.png  Android: the mark, and a thin light along the edge
//   splash-icon.png          the icon with rounded corners and that light
//   favicon.png              the same, small
//
// The ribbons come from src/ui/ribbons.ts and the mark from
// src/ui/logoMark.ts; Chrome turns the drawing into PNG files. Run it again
// when either changes (adaptive-monochrome.png is the bare mark and is not
// made here):
//
//   cd mobile && bun scripts/render-icons.js
//
// Chrome is taken from the CHROME environment variable, or from its usual
// place on macOS.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { logoMarkSvg } from "../src/ui/logoMark";
import { PAGE, RIBBON_COLOURS, ribbonStrokes } from "../src/ui/ribbons";

const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = resolve(import.meta.dir, "../assets");
const work = mkdtempSync(join(tmpdir(), "icons-"));

// The icon is designed in a 300 x 300 box, and the glass fills all of it.
const TILE = 300;
// The square of the 390 x 844 background seen through the glass; all three
// ribbons cross it.
const CROP = { x: 30, y: 262, size: 330 };
// The thin light along the edge has to be drawn for one icon shape, because
// the phone cuts the shape, not the picture. These are measured on a Xiaomi
// MI 8: it shows the middle SHOWN px of the layers (a little less than the
// two thirds Android names), as a rounded square whose corners are a quarter
// of its width. A launcher that shows more gets the line a little inside the
// edge, with a lit bevel outside it; one that cuts a circle shows glints at
// the four sides.
const SHOWN = 283;
const corner = (side) => side / 4;
const CORNER = corner(TILE);
// Width of the lit bevel outside the line.
const BEVEL = 12;
// An Android adaptive icon shows the middle two thirds of its layers.
const ADAPTIVE = TILE * 1.5;
// The ribbons are drawn this far past the picture, so the blur has no rim.
const BLEED = 40;
const MARK = 190;

const strokes = ribbonStrokes("home", RIBBON_COLOURS.dark)
  .map(
    (s) =>
      `<path d="${s.d}" fill="none" stroke="${s.color}" stroke-width="${s.width}" stroke-linecap="round" opacity="${s.opacity}"${s.dy ? ` transform="translate(0 ${s.dy})"` : ""}/>`,
  )
  .join("");

const FILL = "position:absolute;left:0;top:0;right:0;bottom:0;";

/**
 * The ribbons behind a `box` px square whose middle TILE px is the icon,
 * blurred by `blur` px. They are drawn larger than the square and moved back,
 * so the same part of the ribbons is always in the same place.
 */
function behind(box, blur, more) {
  const side = box + 2 * BLEED;
  const grow = (CROP.size * (side - TILE)) / TILE / 2;
  const view = `${CROP.x - grow} ${CROP.y - grow} ${CROP.size + 2 * grow} ${CROP.size + 2 * grow}`;
  return `<svg width="${side}" height="${side}" viewBox="${view}" preserveAspectRatio="xMidYMid slice" style="position:absolute;left:${-BLEED}px;top:${-BLEED}px;display:block;background:${PAGE.dark.canvas};filter:blur(${blur}px) ${more}">${strokes}</svg>`;
}

/**
 * Green glass filling a `box` px square: the ribbons seen through it, the
 * green tint, light from the top and grain. No edge is drawn, because the
 * shape of the icon is the phone's to choose.
 */
function glass(box) {
  return (
    behind(box, 10, "saturate(150%) brightness(1.05)") +
    `<div style="${FILL}background:linear-gradient(180deg, rgba(96,206,148,0.5) 0%, rgba(46,150,96,0.34) 100%)"></div>` +
    `<div style="${FILL}background:linear-gradient(180deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0) 38%)"></div>` +
    `<svg width="${box}" height="${box}" style="position:absolute;left:0;top:0;opacity:0.25;mix-blend-mode:soft-light"><filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" seed="11" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 2.2 -0.55"/></filter><rect width="${box}" height="${box}" filter="url(#grain)"/></svg>`
  );
}

const RING = "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)";
const ringMask = (pad) =>
  `box-sizing:border-box;padding:${pad}px;-webkit-mask:${RING};-webkit-mask-composite:xor;mask:${RING};mask-composite:exclude;`;

/**
 * The thin light along the edge of the glass, as on current iPhone icons: a
 * crisp line, brightest at the top left where the light comes from and faint
 * along the bottom right, and a soft glow just inside it. It is drawn for a
 * TILE px rounded square and has a see-through middle.
 */
function rim(radius) {
  return (
    `<div style="${FILL}border-radius:${radius}px;box-shadow:inset 0 3px 6px rgba(255,255,255,0.22), inset 0 -3px 8px rgba(255,255,255,0.07)"></div>` +
    `<div style="${FILL}border-radius:${radius}px;${ringMask(2.5)}background:linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.6) 20%, rgba(255,255,255,0.16) 48%, rgba(255,255,255,0.22) 70%, rgba(255,255,255,0.7) 100%)"></div>`
  );
}

/** The mark, with the soft shadow a glass layer casts on the one under it. */
const mark = `<div style="${FILL}display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 5px rgba(8,40,24,0.32))">${logoMarkSvg(MARK, { main: "#FFFFFF", pale: "#9CF0BC", paleOpacity: 0.5 })}</div>`;
/** A `side` px square in the middle of the Android layers. */
const inAdaptive = (side, body) =>
  `<div style="position:absolute;left:${(ADAPTIVE - side) / 2}px;top:${(ADAPTIVE - side) / 2}px;width:${side}px;height:${side}px">${body}</div>`;
// The line where the MI 8 cuts the icon, and a soft lit band outside it for
// launchers that show more.
const adaptiveRim =
  inAdaptive(
    SHOWN + 2 * BEVEL,
    `<div style="${FILL}border-radius:${corner(SHOWN) + BEVEL}px;${ringMask(BEVEL)}background:linear-gradient(135deg, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.12) 30%, rgba(255,255,255,0.04) 55%, rgba(255,255,255,0.14) 100%)"></div>`,
  ) + inAdaptive(SHOWN, rim(corner(SHOWN)));
const rounded = glass(TILE) + rim(CORNER) + mark;
const pictures = [
  // The square icon has no rim: whoever shows it cuts its own shape.
  { name: "icon", px: 1024, box: TILE, body: glass(TILE) + mark },
  {
    name: "adaptive-background",
    px: 1024,
    box: ADAPTIVE,
    body: glass(ADAPTIVE),
  },
  {
    name: "adaptive-foreground",
    px: 1024,
    box: ADAPTIVE,
    body: adaptiveRim + mark,
  },
  { name: "splash-icon", px: 1024, box: TILE, body: rounded, radius: CORNER },
  { name: "favicon", px: 96, box: TILE, body: rounded, radius: CORNER },
];

let failed = false;
for (const { name, px, box, body, radius = 0 } of pictures) {
  const page = join(work, `${name}.html`);
  // The drawing is scaled to the picture's size; the page stays see-through.
  writeFileSync(
    page,
    `<!doctype html><html><head><style>html{overflow:hidden}html,body{margin:0;width:100%;height:100%;background:transparent}</style></head><body>` +
      `<div style="position:relative;width:${box}px;height:${box}px;overflow:hidden;border-radius:${radius}px;transform:scale(${px / box});transform-origin:0 0">${body}</div>` +
      `</body></html>`,
  );
  const result = Bun.spawnSync([
    chrome,
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--force-device-scale-factor=1",
    "--default-background-color=00000000",
    `--window-size=${px},${px}`,
    `--user-data-dir=${join(work, "profile")}`,
    `--screenshot=${join(out, `${name}.png`)}`,
    pathToFileURL(page).href,
  ]);
  if (result.exitCode !== 0) {
    failed = true;
    console.error(`${name}: Chrome ended with code ${result.exitCode}`);
  } else console.log(`${name}.png  ${px} x ${px}`);
}
rmSync(work, { recursive: true, force: true });
if (failed) process.exit(1);
