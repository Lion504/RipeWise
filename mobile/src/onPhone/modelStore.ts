// Where the model lives on the phone, whether it is complete, and the real
// file operations behind the resumable download.
import type * as FileSystem from "expo-file-system";
import { downloadModel, remainingBytes, type DownloadIO } from "./download";
import {
  FIRST_RELEASE_SHA256,
  MODEL_FILES,
  MODEL_REVISION,
  type ModelFile,
} from "./manifest";

const fsModule = () => require("expo-file-system") as typeof FileSystem;
const BLOCK = 4 * 1024 * 1024;

const plain = (uri: string) => uri.replace(/^file:\/\//, "");
/** `expo-file-system` wants file:// URIs; the downloader uses plain paths. */
const uri = (path: string) => (path.startsWith("/") ? `file://${path}` : path);

export function modelDir(): string {
  const fs = fsModule();
  return plain(new fs.Directory(fs.Paths.document, "model").uri).replace(
    /\/$/,
    "",
  );
}

function ensureParent(path: string) {
  const fs = fsModule();
  const parent = path.slice(0, path.lastIndexOf("/"));
  new fs.Directory(uri(parent)).create({
    idempotent: true,
    intermediates: true,
  });
}

const RECORD_FILE = "installed.json";

/**
 * Checksums of the files in the model folder, by path inside it. A folder with
 * no record was filled by the first release, which did not write one.
 */
function readInstalled(): Record<string, string> {
  try {
    const fs = fsModule();
    const file = new fs.File(uri(`${modelDir()}/${RECORD_FILE}`));
    if (!file.exists) return { ...FIRST_RELEASE_SHA256 };
    const parsed: unknown = JSON.parse(file.textSync());
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
      return parsed as Record<string, string>;
  } catch {
    // An unreadable record means nothing is known: files are fetched again.
  }
  return {};
}

function writeInstalled(record: Record<string, string>) {
  const fs = fsModule();
  const path = `${modelDir()}/${RECORD_FILE}`;
  ensureParent(path);
  const file = new fs.File(uri(path));
  if (!file.exists) file.create();
  file.writeSync(JSON.stringify(record));
}

const inModelDir = (path: string) => path.slice(modelDir().length + 1);

// One counter for the whole app run, so a new download never reuses the name of
// a range file that a cancelled download may still hold.
let counter = 0;

export function nativeIO(): DownloadIO {
  const fs = fsModule();
  return {
    freeBytes: () => fs.Paths.availableDiskSpace,
    size(path) {
      const file = new fs.File(uri(path));
      return file.exists ? file.size : null;
    },
    async fetchRange(url, start, end, signal, onBytes) {
      const tmp = `${modelDir()}/.range-${counter++}.tmp`;
      ensureParent(tmp);
      const file = new fs.File(uri(tmp));
      if (file.exists) file.delete();
      let last = 0;
      const task = fs.File.createDownloadTask(url, file, {
        headers: { Range: `bytes=${start}-${end}` },
        signal,
        onProgress: ({ bytesWritten }) => {
          onBytes(bytesWritten - last);
          last = bytesWritten;
        },
      });
      try {
        await task.downloadAsync();
      } catch (error) {
        if (file.exists) file.delete();
        throw error;
      }
      return tmp;
    },
    async appendChunk(chunkPath, partPath, offset) {
      ensureParent(partPath);
      const part = new fs.File(uri(partPath));
      if (!part.exists) part.create();
      const from = new fs.File(uri(chunkPath)).open(fs.FileMode.ReadOnly);
      const to = part.open(fs.FileMode.ReadWrite);
      try {
        to.offset = offset;
        for (;;) {
          const bytes = await from.readBytes(BLOCK);
          if (bytes.length === 0) break;
          await to.writeBytes(bytes);
        }
      } finally {
        from.close();
        to.close();
      }
      new fs.File(uri(chunkPath)).delete();
    },
    async rename(from, to) {
      const dest = new fs.File(uri(to));
      if (dest.exists) dest.delete();
      await new fs.File(uri(from)).move(dest);
    },
    async remove(path) {
      const file = new fs.File(uri(path));
      if (file.exists) file.delete();
    },
    sha256: (path) => new fs.File(uri(path)).digest("SHA-256"),
    installed: (path) => readInstalled()[inModelDir(path)] ?? null,
    markInstalled(path, sha256) {
      writeInstalled({ ...readInstalled(), [inModelDir(path)]: sha256 });
    },
  };
}

export type ModelStatus =
  | { state: "ready" }
  | {
      state: "absent";
      remainingBytes: number;
      /** Every file is here, but a newer release replaced some of them. */
      update: boolean;
    };

/** The model is ready when every file is present and is the pinned release's. */
export function readModelStatus(io: DownloadIO = nativeIO()): ModelStatus {
  const dir = modelDir();
  const left = remainingBytes(io, dir, MODEL_FILES);
  return left === 0
    ? { state: "ready" }
    : {
        state: "absent",
        remainingBytes: left,
        update: MODEL_FILES.every(
          (f) => io.size(`${dir}/${f.path}`) === f.size,
        ),
      };
}

/** Removes leftover range files from a download that was cut off. */
export function cleanupRangeTemps(): void {
  try {
    const fs = fsModule();
    const dir = new fs.Directory(uri(modelDir()));
    if (!dir.exists) return;
    for (const entry of dir.list())
      if (/^\.range-.*\.tmp$/.test(entry.name)) entry.delete();
  } catch {
    // Not critical: the next download starts anyway.
  }
}

export function startModelDownload(
  signal: AbortSignal,
  onProgress: (p: { doneBytes: number; totalBytes: number }) => void,
  files: ModelFile[] = MODEL_FILES,
) {
  cleanupRangeTemps();
  return downloadModel({
    io: nativeIO(),
    dir: modelDir(),
    files,
    signal,
    onProgress,
  });
}

/** Removes the downloaded model and any partial download. */
export function deleteModel(): void {
  const fs = fsModule();
  const dir = new fs.Directory(uri(modelDir()));
  if (dir.exists) dir.delete();
}

export { MODEL_REVISION };
