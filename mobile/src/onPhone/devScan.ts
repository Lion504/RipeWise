// Developer-only check for the on-phone model. In a debug build, if the app's
// document folder holds `devscan/photos.json` (a list of {name, uri, width,
// height}), the photos are scanned through the on-phone service and the results
// and timings are written to the log (tag ReactNativeJS, prefix "[onphone]").
// The model lives in `<document folder>/model` (the app downloads it there).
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
    // The same service the app uses, so the scans also land in History.
    const AsyncStorage = (
      require("@react-native-async-storage/async-storage") as {
        default: import("../types").StorageAdapter;
      }
    ).default;
    const { createPhoneService } =
      require("./phoneService") as typeof import("./phoneService");
    const service = createPhoneService({
      storage: AsyncStorage,
      getScanner: async () => scanner,
    });
    try {
      say(`ready after ${Date.now() - t0} ms`);
      for (const p of photos) {
        const t = Date.now();
        const scan = await service.analysePhoto(p);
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
