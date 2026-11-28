// Resumable model download. Each file is fetched in fixed-size ranges and
// appended to a `.part` file; the size of that file is the resume point, so an
// interrupted download (connection lost, app closed) continues from the last
// finished range instead of starting over. A finished file is checked against
// its SHA-256 and then renamed into place.
import { fileUrl, type ModelFile } from "./manifest";

export const CHUNK_BYTES = 8 * 1024 * 1024;
/** Free space kept back on top of what is still to download. */
export const SPARE_BYTES = 100 * 1024 * 1024;

export type DownloadProgress = { doneBytes: number; totalBytes: number };

/** Everything the downloader needs from the phone; faked in tests. */
export type DownloadIO = {
  freeBytes(): number;
  size(path: string): number | null;
  /** Downloads bytes [start, end] of `url` to a temporary file and returns its path. */
  fetchRange(
    url: string,
    start: number,
    end: number,
    signal: AbortSignal,
    onBytes: (n: number) => void,
  ): Promise<string>;
  /** Writes the bytes of `chunkPath` into `partPath` at `offset`, then deletes the chunk. */
  appendChunk(
    chunkPath: string,
    partPath: string,
    offset: number,
  ): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  sha256(path: string): Promise<string>;
  /** Checksum recorded for a finished file, or null when none is known. */
  installed(path: string): string | null;
  /** Records the checksum of a file that was just verified and put in place. */
  markInstalled(path: string, sha256: string): void;
};

export class DownloadError extends Error {
  constructor(
    readonly code: "NO_SPACE" | "NETWORK" | "BAD_FILE" | "CANCELLED",
    message: string,
  ) {
    super(message);
  }
}

export type DownloadOptions = {
  io: DownloadIO;
  dir: string;
  files: ModelFile[];
  signal: AbortSignal;
  onProgress?(p: DownloadProgress): void;
  /** Tries per range before giving up (default 4). */
  attempts?: number;
  /** Pause between tries in ms (default 1500, doubled each time). */
  backoffMs?: number;
  wait?(ms: number): Promise<void>;
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * A file is finished when it has the right size and was verified against the
 * checksum the app now expects. Two releases can have files of the same size,
 * so the size alone does not tell them apart.
 */
function isCurrent(
  io: Pick<DownloadIO, "size" | "installed">,
  target: string,
  file: ModelFile,
): boolean {
  return io.size(target) === file.size && io.installed(target) === file.sha256;
}

/** Bytes still to fetch, counting finished files and whole ranges already saved. */
export function remainingBytes(
  io: Pick<DownloadIO, "size" | "installed">,
  dir: string,
  files: ModelFile[],
): number {
  let left = 0;
  for (const f of files) {
    if (isCurrent(io, `${dir}/${f.path}`, f)) continue;
    // A download continues from the last whole range, so a partly written
    // range counts as not downloaded.
    const part = Math.min(io.size(`${dir}/${f.path}.part`) ?? 0, f.size);
    left += f.size - part + (part % CHUNK_BYTES);
  }
  return left;
}

/**
 * Downloads the files. A cancel ends it at once with CANCELLED, also when the
 * step that is running never finishes after the cancel (seen on a phone: the
 * state stayed "downloading" although nothing arrived any more).
 */
export async function downloadModel(o: DownloadOptions): Promise<void> {
  const { signal } = o;
  let onAbort = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    onAbort = () => reject(new DownloadError("CANCELLED", "Cancelled."));
  });
  // The steps go on to their next cancel check by themselves; what they report
  // after the cancel is of no interest and must not reach the screen.
  let live = true;
  const steps = runDownload({
    ...o,
    onProgress: (p) => {
      if (live) o.onProgress?.(p);
    },
  });
  steps.catch(() => undefined);
  if (signal.aborted) onAbort();
  else signal.addEventListener("abort", onAbort, { once: true });
  try {
    await Promise.race([steps, cancelled]);
  } finally {
    live = false;
    signal.removeEventListener("abort", onAbort);
  }
}

async function runDownload(o: DownloadOptions): Promise<void> {
  const { io, dir, files, signal } = o;
  const attempts = o.attempts ?? 4;
  const wait = o.wait ?? sleep;
  const total = files.reduce((n, f) => n + f.size, 0);
  const left = remainingBytes(io, dir, files);
  if (io.freeBytes() < left + SPARE_BYTES)
    throw new DownloadError(
      "NO_SPACE",
      "There is not enough free storage for the model.",
    );
  let done = total - left;
  const report = () => o.onProgress?.({ doneBytes: done, totalBytes: total });
  report();
  const check = () => {
    if (signal.aborted) throw new DownloadError("CANCELLED", "Cancelled.");
  };

  for (const file of files) {
    const target = `${dir}/${file.path}`;
    const part = `${target}.part`;
    if (isCurrent(io, target, file)) continue;
    for (let verify = 1; ; verify++) {
      let have = Math.min(io.size(part) ?? 0, file.size);
      have -= have % CHUNK_BYTES; // continue from the last whole range
      while (have < file.size) {
        check();
        const end = Math.min(have + CHUNK_BYTES, file.size) - 1;
        let chunk: string | null = null;
        let seen = 0;
        for (let attempt = 1; ; attempt++) {
          // No new request once cancelled, also after a wait between tries.
          check();
          try {
            chunk = await io.fetchRange(
              fileUrl(file),
              have,
              end,
              signal,
              (n) => {
                seen += n;
                done += n;
                report();
              },
            );
            if (io.size(chunk) !== end - have + 1)
              throw new Error("short range");
            break;
          } catch (error) {
            done -= seen;
            seen = 0;
            check();
            if (attempt >= attempts)
              throw new DownloadError(
                "NETWORK",
                "The download was interrupted. Check the connection and try again.",
              );
            await wait((o.backoffMs ?? 1500) * 2 ** (attempt - 1));
          }
        }
        // Nothing is written for a download that was cancelled meanwhile.
        check();
        await io.appendChunk(chunk, part, have);
        // Count the range exactly once, whatever the progress callback saw.
        done += end - have + 1 - seen;
        have = end + 1;
        report();
      }
      const actual = await io.sha256(part);
      // A cancelled download puts no file in place and removes nothing.
      check();
      if (actual === file.sha256) {
        await io.rename(part, target);
        io.markInstalled(target, actual);
        break;
      }
      await io.remove(part);
      done -= file.size;
      report();
      if (verify >= 2)
        throw new DownloadError(
          "BAD_FILE",
          "A downloaded file did not match its checksum.",
        );
    }
  }
}
