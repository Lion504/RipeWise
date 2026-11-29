import { describe, expect, test } from "bun:test";
import { createScannerHost } from "../src/onPhone/host";
import type { OnPhoneScanner } from "../src/onPhone";
import { createPhoneService } from "../src/onPhone/phoneService";
import { runScan } from "../src/onPhone/scan";
import type { StorageAdapter } from "../src/types";

function memory(): StorageAdapter {
  const data = new Map<string, string>();
  return {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => void data.set(k, v),
  };
}
const photo = { uri: "file:///p.jpg", width: 100, height: 100 };
function scanner(answers: string[]): OnPhoneScanner {
  return {
    scan: (_p, expected) =>
      runScan(async () => answers.shift() ?? "", "x", {
        expectedProduce: expected,
      }),
    release: async () => undefined,
  };
}

describe("phone service", () => {
  test("scans, attaches the bundled guide and keeps history on the phone", async () => {
    const service = createPhoneService({
      storage: memory(),
      getScanner: async () =>
        scanner(['{"produce":"banana"}', '{"stage":"ripe"}']),
    });
    expect((await service.getHistory()).total).toBe(0);
    const scan = await service.analysePhoto(photo);
    expect(scan).toMatchObject({
      status: "assessed",
      produce: "banana",
      ripeness: "ripe",
      guide: { id: "banana-selection", version: "2" },
    });
    expect((await service.getHistory()).items.map((s) => s.id)).toEqual([
      scan.id,
    ]);
    expect((await service.getScan(scan.id)).produce).toBe("banana");
    const guide = await service.getGuide("banana");
    expect(guide.id).toBe(scan.guide!.id);
    await service.deleteScan(scan.id);
    expect((await service.getHistory()).total).toBe(0);
  });

  test("saves each scan with the label from modelLabel", async () => {
    const service = createPhoneService({
      storage: memory(),
      getScanner: async () =>
        scanner(['{"produce":"banana"}', '{"stage":"ripe"}']),
      modelLabel: () => "test label",
    });
    const scan = await service.analysePhoto(photo);
    expect(scan.inference.model).toBe("test label");
    expect((await service.getHistory()).items[0]!.inference.model).toBe(
      "test label",
    );
  });

  test("unsupported photos get no guide; newest scan comes first", async () => {
    const answers = [
      '{"produce":"none"}',
      '{"produce":"apple"}',
      '{"stage":"mature"}',
    ];
    const service = createPhoneService({
      storage: memory(),
      getScanner: async () => scanner(answers),
    });
    const first = await service.analysePhoto(photo);
    expect(first.guide).toBeNull();
    const second = await service.analysePhoto(photo);
    expect(second.guide).toEqual({ id: "apple-selection", version: "1" });
    expect((await service.getHistory()).items[0]!.id).toBe(second.id);
  });

  test("trims to the keep setting and removes the photos of trimmed scans", async () => {
    const removed: string[] = [];
    const answers = Array(3)
      .fill(['{"produce":"banana"}', '{"stage":"ripe"}'])
      .flat();
    const service = createPhoneService({
      storage: memory(),
      getScanner: async () => scanner(answers),
      keepLimit: () => 2,
      removePhoto: async (id) => void removed.push(id),
    });
    const a = await service.analysePhoto(photo);
    await service.analysePhoto(photo);
    expect(removed).toEqual([]);
    await service.analysePhoto(photo);
    expect((await service.getHistory()).total).toBe(2);
    expect(removed).toEqual([a.id]);
  });

  test("bundled facts and guides exist for every fruit", async () => {
    const service = createPhoneService({
      storage: memory(),
      getScanner: async () => scanner([]),
    });
    for (const p of ["banana", "apple", "tomato"] as const) {
      expect((await service.getFacts(p)).nutrients).not.toBeNull();
      expect((await service.getGuide(p)).points.length).toBeGreaterThan(3);
    }
  });

  test("a cancelled scan is not saved and a failed load is a clear error", async () => {
    const storage = memory();
    const c = new AbortController();
    const service = createPhoneService({
      storage,
      getScanner: async () => {
        c.abort();
        return scanner(['{"produce":"banana"}', '{"stage":"ripe"}']);
      },
    });
    await expect(service.analysePhoto(photo, c.signal)).rejects.toThrow();
    expect((await service.getHistory()).total).toBe(0);
    const broken = createPhoneService({
      storage,
      getScanner: async () => {
        throw new Error("oom");
      },
    });
    await expect(broken.analysePhoto(photo)).rejects.toMatchObject({
      code: "MODEL_UNAVAILABLE",
    });
  });
});

describe("scanner host", () => {
  test("loads once, reports the loading state, and loads again after a failure", async () => {
    let loads = 0;
    let fail = true;
    const host = createScannerHost(async () => {
      loads += 1;
      await new Promise((r) => setTimeout(r, 5));
      if (fail) throw new Error("x");
      return scanner([]);
    });
    const states: string[] = [];
    host.subscribe((s) => states.push(s));
    await expect(host.get()).rejects.toThrow();
    fail = false;
    await Promise.all([host.get(), host.get()]);
    expect(loads).toBe(2);
    expect(states).toEqual(["loading", "error", "loading", "ready"]);
    await host.release();
    expect(host.state).toBe("idle");
  });

  test("a release during a load never leaves two models, and the stale load is dropped", async () => {
    let live = 0;
    let peak = 0;
    let loads = 0;
    const host = createScannerHost(async () => {
      loads += 1;
      live += 1;
      peak = Math.max(peak, live);
      await new Promise((r) => setTimeout(r, 10));
      return {
        scan: async () => {
          throw new Error("unused");
        },
        release: async () => {
          live -= 1;
        },
      };
    });
    const first = host.get();
    const stale = first.then(
      () => "loaded",
      () => "dropped",
    );
    const released = host.release();
    const second = host.get();
    await released;
    expect(await stale).toBe("dropped");
    await second;
    expect(host.state).toBe("ready");
    expect(peak).toBe(1);
    expect(live).toBe(1);
    expect(loads).toBe(2);
    await host.release();
    expect(live).toBe(0);
  });
});
