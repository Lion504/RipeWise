import { describe, expect, test } from "bun:test";
import { deleteAllScans, pruneHistory } from "../src/services";
import type { RipeWiseService, Scan, ScanPage } from "../src/types";
import { scanFixture } from "./fixtures";

// A fake history where deleted scans disappear, as the real service does.
function fakeService(ids: string[], failOn?: string) {
  let rows: Scan[] = ids.map((id) => ({ ...scanFixture(), id }));
  const deleted: string[] = [];
  const service = {
    async getHistory(limit = 50, offset = 0): Promise<ScanPage> {
      const items = rows.slice(offset, offset + limit);
      return { items, total: rows.length, limit, offset };
    },
    async deleteScan(id: string) {
      if (id === failOn) throw new Error("offline");
      rows = rows.filter((row) => row.id !== id);
      deleted.push(id);
    },
  } as unknown as RipeWiseService;
  return { service, deleted, remaining: () => rows.length };
}

describe("deleteAllScans", () => {
  test("deletes every scan across pages and removes photos", async () => {
    const ids = Array.from({ length: 120 }, (_, i) => `scan-${i}`);
    const { service, deleted, remaining } = fakeService(ids);
    const photos: string[] = [];
    const count = await deleteAllScans(service, async (id) => {
      photos.push(id);
    });
    expect(count).toBe(120);
    expect(deleted.length).toBe(120);
    expect(remaining()).toBe(0);
    await Promise.resolve();
    expect(photos.length).toBe(120);
  });

  test("returns zero for an empty history", async () => {
    const { service } = fakeService([]);
    expect(await deleteAllScans(service, async () => {})).toBe(0);
  });

  test("stops at the first failure and reports it", async () => {
    const { service, remaining } = fakeService(["a", "b", "c"], "b");
    await expect(deleteAllScans(service, async () => {})).rejects.toThrow(
      "offline",
    );
    expect(remaining()).toBe(2);
  });
});

describe("pruneHistory", () => {
  const ids = Array.from({ length: 7 }, (_, i) => `scan-${i}`);
  test("keeps the newest scans and deletes the rest with their photos", async () => {
    const { service, deleted, remaining } = fakeService(ids);
    const photos: string[] = [];
    const count = await pruneHistory(service, 5, async (id) => {
      photos.push(id);
    });
    expect(count).toBe(2);
    expect(deleted).toEqual(["scan-5", "scan-6"]);
    expect(remaining()).toBe(5);
    await Promise.resolve();
    expect(photos).toEqual(["scan-5", "scan-6"]);
  });

  test("does nothing with no limit or when under the limit", async () => {
    const { service, deleted } = fakeService(ids);
    expect(await pruneHistory(service, null, async () => {})).toBe(0);
    expect(await pruneHistory(service, 50, async () => {})).toBe(0);
    expect(deleted).toEqual([]);
  });

  test("reports a failure so the caller can ignore or show it", async () => {
    const { service } = fakeService(ids, "scan-5");
    await expect(pruneHistory(service, 5, async () => {})).rejects.toThrow(
      "offline",
    );
  });
});
