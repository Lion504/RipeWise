import { describe, expect, test } from "bun:test";
import {
  createDefaultPhotoStore,
  createPhotoStore,
  type PhotoFiles,
} from "../src/photoStore";

class MemoryFiles implements PhotoFiles {
  directory = "memory://scan-photos";
  files = new Set<string>();
  copies: { from: string; to: string }[] = [];
  ensured = 0;
  failCopy = false;
  async ensureDirectory() {
    this.ensured += 1;
  }
  exists(uri: string) {
    return this.files.has(uri);
  }
  async copy(from: string, to: string) {
    if (this.failCopy) throw new Error("disk full");
    this.copies.push({ from, to });
    this.files.add(to);
  }
  async delete(uri: string) {
    this.files.delete(uri);
  }
}

const SOURCE = "file:///cache/camera-1.jpg";

describe("photo store", () => {
  test("save then photoUri returns the stored path", async () => {
    const files = new MemoryFiles();
    const store = createPhotoStore(files);
    await store.savePhoto("scan_abc123", SOURCE);
    expect(store.photoUri("scan_abc123")).toBe(
      "memory://scan-photos/scan_abc123.jpg",
    );
    expect(files.copies).toEqual([
      { from: SOURCE, to: "memory://scan-photos/scan_abc123.jpg" },
    ]);
  });

  test("photoUri for an unknown ID returns null", () => {
    const store = createPhotoStore(new MemoryFiles());
    expect(store.photoUri("scan_missing")).toBeNull();
  });

  test("delete removes the photo, and deleting again does not throw", async () => {
    const files = new MemoryFiles();
    const store = createPhotoStore(files);
    await store.savePhoto("scan_abc123", SOURCE);
    await store.deletePhoto("scan_abc123");
    expect(store.photoUri("scan_abc123")).toBeNull();
    await expect(store.deletePhoto("scan_abc123")).resolves.toBeUndefined();
  });

  test("unsafe scan IDs are rejected and nothing is written", async () => {
    for (const id of ["../x", "a/b", "", "a.b", "scan 1"]) {
      const files = new MemoryFiles();
      const store = createPhotoStore(files);
      await expect(store.savePhoto(id, SOURCE)).rejects.toThrow();
      expect(files.copies).toHaveLength(0);
      expect(files.ensured).toBe(0);
      expect(store.photoUri(id)).toBeNull();
    }
  });

  test("a copy failure rejects savePhoto", async () => {
    const files = new MemoryFiles();
    files.failCopy = true;
    const store = createPhotoStore(files);
    await expect(store.savePhoto("scan_abc123", SOURCE)).rejects.toThrow(
      "disk full",
    );
    expect(store.photoUri("scan_abc123")).toBeNull();
  });
});

describe("default photo store by platform", () => {
  test("web keeps no photos: reads are null, writes resolve, files are never built", async () => {
    let built = 0;
    const store = createDefaultPhotoStore("web", () => {
      built += 1;
      return new MemoryFiles();
    });
    expect(store.photoUri("scan_abc123")).toBeNull();
    await expect(
      store.savePhoto("scan_abc123", SOURCE),
    ).resolves.toBeUndefined();
    await expect(store.deletePhoto("scan_abc123")).resolves.toBeUndefined();
    expect(built).toBe(0);
  });

  test("native: a throwing file factory makes photoUri null and savePhoto reject", async () => {
    let built = 0;
    const store = createDefaultPhotoStore("ios", () => {
      built += 1;
      throw new TypeError("validatePath is not a function");
    });
    expect(store.photoUri("scan_abc123")).toBeNull();
    await expect(store.savePhoto("scan_abc123", SOURCE)).rejects.toThrow();
    expect(store.photoUri("scan_abc123")).toBeNull();
    expect(built).toBe(1);
  });

  test("native: a throwing exists makes photoUri null instead of throwing", () => {
    const files = new MemoryFiles();
    files.exists = () => {
      throw new Error("file system unavailable");
    };
    const store = createDefaultPhotoStore("android", () => files);
    expect(store.photoUri("scan_abc123")).toBeNull();
  });

  test("native: a working file factory behaves like the plain store", async () => {
    const files = new MemoryFiles();
    const store = createDefaultPhotoStore("android", () => files);
    await store.savePhoto("scan_abc123", SOURCE);
    expect(store.photoUri("scan_abc123")).toBe(
      "memory://scan-photos/scan_abc123.jpg",
    );
    await store.deletePhoto("scan_abc123");
    expect(store.photoUri("scan_abc123")).toBeNull();
  });
});
