// Renders the page background into the images in assets/backdrop: for each
// theme (light, dark) and each ribbon version (home, calm) a sharp image and a
// blurred one. The drawing comes from src/ui/ribbons.ts; Chrome turns it into
// PNG files. Run it again whenever a ribbon, glow or blur value changes:
//
//   cd mobile && bun scripts/render-backdrops.js
//
// Chrome is taken from the CHROME environment variable, or from its usual
// place on macOS.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { backdropSize, backdropSvg } from "../src/ui/ribbons";

const chrome =
  process.env.CHROME ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const out = resolve(import.meta.dir, "../assets/backdrop");
const work = mkdtempSync(join(tmpdir(), "backdrops-"));
mkdirSync(out, { recursive: true });

const schemes = ["light", "dark"];
const variants = ["home", "calm"];
const kinds = ["sharp", "soft"];

let failed = false;
for (const scheme of schemes)
  for (const variant of variants)
    for (const kind of kinds) {
      const name = `${scheme}-${variant}-${kind}`;
      const { width, height } = backdropSize(kind);
      // A page with no margins, so the picture fills the window exactly.
      const page = join(work, `${name}.html`);
      writeFileSync(
        page,
        `<!doctype html><html><head><style>html,body{margin:0;overflow:hidden;background:transparent}svg{display:block}</style></head><body>${backdropSvg(scheme, variant, kind)}</body></html>`,
      );
      const result = Bun.spawnSync([
        chrome,
        "--headless=new",
        "--disable-gpu",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        `--window-size=${width},${height}`,
        `--user-data-dir=${join(work, "profile")}`,
        `--screenshot=${join(out, `${name}.png`)}`,
        pathToFileURL(page).href,
      ]);
      if (result.exitCode !== 0) {
        failed = true;
        console.error(`${name}: Chrome ended with code ${result.exitCode}`);
      } else console.log(`${name}.png  ${width} x ${height}`);
    }
rmSync(work, { recursive: true, force: true });
if (failed) process.exit(1);
