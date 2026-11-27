// Developer-only check for the on-phone model. In a debug build, if the app's
// document folder holds `devscan/photos.json` (a list of {name, uri, width,
// height}), the photos are scanned through the on-phone service and the results
// and timings are written to the log (tag ReactNativeJS, prefix "[onphone]").
// The model lives in `<document folder>/model` (pushed with adb for now).
import { Platform } from "react-native";

declare const __DEV__: boolean;

async function main() {
  const fs = require("expo-file-system") as typeof import("expo-file-system");
  const list = new fs.File(fs.Paths.document, "devscan", "photos.json");
  if (!list.exists) return;
  const say = (m: string) => console.log(`[onphone] ${m}`);
  try {
    const photos = JSON.parse(await list.text()) as {
      name: string;
      uri: string;
      width: number;
      height: number;
    }[];
    const { createOnPhoneScanner } =
      require("./index") as typeof import("./index");
    const dir = new fs.Directory(fs.Paths.document, "model").uri;
    const t0 = Date.now();
    const scanner = await createOnPhoneScanner(dir, say);
    try {
      say(`ready after ${Date.now() - t0} ms`);
      for (const p of photos) {
        const t = Date.now();
        const scan = await scanner.scan(p);
        say(
          `RESULT ${p.name} total=${Date.now() - t} ms ${JSON.stringify({
            status: scan.status,
            produce: scan.produce,
            ripeness: scan.ripeness,
            selection_note: scan.selection_note,
          })}`,
        );
      }
      say("DONE");
    } finally {
      await scanner.release();
    }
  } catch (error) {
    say(`ERROR ${String(error)}`);
  }
}

if (__DEV__ && Platform.OS === "android") setTimeout(() => void main(), 3000);
