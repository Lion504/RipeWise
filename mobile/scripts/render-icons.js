// Renders the app icon into the files in assets: the RipeWise mark, a ripeness
// ring with a leaf, flat on white.
//
//   icon.png                 the whole icon, a white square
//   adaptive-foreground.png  Android: the mark only, small enough for the
//                            circle a launcher may cut from the middle
//   favicon.png              a white rounded tile with the mark, small
//   logo-mark.png            the mark only, see-through, for use in the app
//   logo-mark-dark.png       the same for the dark tile (lighter leaf)
//   adaptive-monochrome.png  Android themed icon: the mark in one colour, the
//                            same size and place as adaptive-foreground.png
//
// The mark comes from src/ui/logoMark.ts; Chrome turns the drawing into PNG
// files. The Android background is the plain colour #FFFFFF in app.json. Run it again when the mark
// changes:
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

const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = resolve(import.meta.dir, "../assets");
const work = mkdtempSync(join(tmpdir(), "icons-"));

// The mark's box is square and centred on its ring and leaf together, so
// putting it in the middle of a picture centres what is seen.
// `share` is how much of the picture's width the box takes.
const centred = (
  px,
  share,
  background = "transparent",
  radius = 0,
  variant = "light",
) => {
  const side = Math.round(px * share);
  return `<div style="width:${px}px;height:${px}px;background:${background};border-radius:${radius}px;display:flex;align-items:center;justify-content:center">${logoMarkSvg(side, variant)}</div>`;
};

const pictures = [
  // About 76% of the width.
  { name: "icon", px: 1024, body: centred(1024, 0.76, "#FFFFFF") },
  // Android shows the middle 63 to 67% of the layer, cut to a circle at worst:
  // the mark's box is 53% wide; the drawn ring and leaf are about 39% wide and
  // 51% tall, and stay inside a circle 58% of the width across.
  { name: "adaptive-foreground", px: 1024, body: centred(1024, 0.53) },
  {
    name: "favicon",
    px: 96,
    body: centred(96, 0.98, "#FFFFFF", 22),
  },
  {
    name: "adaptive-monochrome",
    px: 1024,
    body: centred(1024, 0.53, "transparent", 0, "mono"),
  },
  { name: "logo-mark", px: 512, body: centred(512, 1) },
  {
    name: "logo-mark-dark",
    px: 512,
    body: centred(512, 1, "transparent", 0, "dark"),
  },
];

let failed = false;
for (const { name, px, body } of pictures) {
  const page = join(work, `${name}.html`);
  writeFileSync(
    page,
    `<!doctype html><html><head><style>html{overflow:hidden}html,body{margin:0;width:100%;height:100%;background:transparent}</style></head><body>${body}</body></html>`,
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
