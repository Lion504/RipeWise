import { describe, expect, test } from "bun:test";
import {
  CHUNK_BYTES,
  DownloadError,
  SPARE_BYTES,
  downloadModel,
  remainingBytes,
  type DownloadIO,
} from "../src/onPhone/download";
import {
  MODEL_FILES,
  MODEL_REVISION,
  MODEL_TOTAL_BYTES,
  fileUrl,
} from "../src/onPhone/manifest";

const MB = 1024 * 1024;
const files = [
  { path: "a.bin", size: 20 * MB + 5, sha256: "sha-a" },
  { path: "b.bin", size: 3 * MB, sha256: "sha-b" },
];

function fakeIO(opts: { failRanges?: number; corrupt?: number } = {}) {
  const disk = new Map<string, number>();
  const record = new Map<string, string>();
  let failRanges = opts.failRanges ?? 0;
  let corrupt = opts.corrupt ?? 0;
  const requests: string[] = [];
  let n = 0;
  const io: DownloadIO = {
    freeBytes: () => 10 * 1024 * MB,
    size: (p) => disk.get(p) ?? null,
    fetchRange: async (url, start, end, _s, onBytes) => {
      requests.push(`${url.split("/").pop()}:${start}-${end}`);
      if (failRanges > 0) {
        failRanges -= 1;
        throw new Error("network");
      }
      const path = `chunk${n++}`;
      disk.set(path, end - start + 1);
      onBytes(end - start + 1);
      return path;
    },
    appendChunk: async (chunk, part, offset) => {
      disk.set(part, offset + disk.get(chunk)!);
      disk.delete(chunk);
    },
    rename: async (from, to) => {
      disk.set(to, disk.get(from)!);
      disk.delete(from);
    },
    remove: async (p) => void disk.delete(p),
    installed: (p) => record.get(p) ?? null,
    markInstalled: (p, sha) => void record.set(p, sha),
    sha256: async (p) => {
      if (corrupt > 0) {
        corrupt -= 1;
        return "wrong";
      }
      return files.find((f) => p.includes(f.path))!.sha256;
    },
  };
  return { io, disk, requests, record };
}
const run = (io: DownloadIO, extra = {}) =>
  downloadModel({
    io,
    dir: "/m",
    files,
    signal: new AbortController().signal,
    wait: async () => undefined,
    ...extra,
  });

describe("manifest", () => {
  test("is pinned to a commit and totals about 813 MB", () => {
    expect(MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(fileUrl(MODEL_FILES[0]!)).toContain(`/resolve/${MODEL_REVISION}/`);
    expect(MODEL_TOTAL_BYTES).toBe(813201120);
    for (const f of MODEL_FILES) expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("downloadModel", () => {
  test("downloads in ranges, checks and renames, reports progress", async () => {
    const { io, disk, requests } = fakeIO();
    const seen: number[] = [];
    await run(io, {
      onProgress: (p: { doneBytes: number }) => seen.push(p.doneBytes),
    });
    expect(disk.get("/m/a.bin")).toBe(20 * MB + 5);
    expect(disk.get("/m/b.bin")).toBe(3 * MB);
    expect(disk.has("/m/a.bin.part")).toBe(false);
    expect(requests).toHaveLength(4);
    expect(seen.at(-1)).toBe(23 * MB + 5);
    expect([...seen].sort((a, b) => a - b)).toEqual(seen);
  });

  test("resumes from the last whole range", async () => {
    const { io, disk, requests } = fakeIO();
    disk.set("/m/a.bin.part", 2 * CHUNK_BYTES + 1000); // partial third range
    await run(io);
    expect(requests[0]).toBe(`a.bin:${2 * CHUNK_BYTES}-${20 * MB + 4}`);
    expect(disk.get("/m/a.bin")).toBe(20 * MB + 5);
  });

  test("progress does not count a partly written range twice", async () => {
    const { io, disk } = fakeIO();
    disk.set("/m/a.bin.part", 2 * CHUNK_BYTES + 1000);
    const seen: number[] = [];
    await run(io, {
      onProgress: (p: { doneBytes: number }) => seen.push(p.doneBytes),
    });
    expect(seen[0]).toBe(2 * CHUNK_BYTES);
    expect(Math.max(...seen)).toBe(23 * MB + 5);
    expect(seen.every((d) => d <= 23 * MB + 5)).toBe(true);
    // Only the last range (the last two reports) reaches the total.
    expect(seen.slice(0, -2).every((d) => d < 23 * MB + 5)).toBe(true);
  });

  test("skips finished files", async () => {
    const { io, disk, requests, record } = fakeIO();
    disk.set("/m/a.bin", 20 * MB + 5);
    record.set("/m/a.bin", "sha-a");
    await run(io);
    expect(requests.every((r) => r.startsWith("b.bin"))).toBe(true);
    expect(remainingBytes(io, "/m", files)).toBe(0);
  });

  test("fetches a file again when it is from another release", async () => {
    const { io, disk, requests, record } = fakeIO();
    // Same size as the new file, but verified against an older checksum.
    disk.set("/m/a.bin", 20 * MB + 5);
    record.set("/m/a.bin", "sha-old");
    disk.set("/m/b.bin", 3 * MB);
    record.set("/m/b.bin", "sha-b");
    expect(remainingBytes(io, "/m", files)).toBe(20 * MB + 5);
    await run(io);
    expect(requests.every((r) => r.startsWith("a.bin"))).toBe(true);
    expect(record.get("/m/a.bin")).toBe("sha-a");
    expect(remainingBytes(io, "/m", files)).toBe(0);
  });

  test("records each file's checksum once it is in place", async () => {
    const { io, record } = fakeIO();
    await run(io);
    expect(record.get("/m/a.bin")).toBe("sha-a");
    expect(record.get("/m/b.bin")).toBe("sha-b");
  });

  test("retries a failed range", async () => {
    const { io, disk } = fakeIO({ failRanges: 2 });
    await run(io);
    expect(disk.get("/m/b.bin")).toBe(3 * MB);
  });

  test("gives up after the allowed tries", async () => {
    const { io } = fakeIO({ failRanges: 99 });
    const error = await run(io, { attempts: 3 }).catch((e) => e);
    expect(error).toBeInstanceOf(DownloadError);
    expect(error.code).toBe("NETWORK");
  });

  test("refuses to start without enough free space", async () => {
    const { io } = fakeIO();
    io.freeBytes = () => 23 * MB + SPARE_BYTES - 1;
    const error = await run(io).catch((e) => e);
    expect(error.code).toBe("NO_SPACE");
  });

  test("downloads a file again once when the checksum is wrong, then fails", async () => {
    const once = fakeIO({ corrupt: 1 });
    await run(once.io);
    expect(once.disk.get("/m/a.bin")).toBe(20 * MB + 5);
    const twice = fakeIO({ corrupt: 2 });
    const error = await run(twice.io).catch((e) => e);
    expect(error.code).toBe("BAD_FILE");
    expect(twice.disk.has("/m/a.bin")).toBe(false);
  });

  test("stops when cancelled", async () => {
    const { io } = fakeIO();
    const c = new AbortController();
    c.abort();
    const error = await run(io, { signal: c.signal }).catch((e) => e);
    expect(error.code).toBe("CANCELLED");
  });
});
