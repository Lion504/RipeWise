import { describe, expect, test } from "bun:test";
import {
  createApiService,
  createPreviewService,
  defaultSettings,
  historyLimit,
  PREVIEW_HISTORY_KEY,
  readSettings,
  saveSettings,
  SETTINGS_KEY,
} from "../src/services";
import { jsonResponse, MemoryStorage, scanFixture } from "./fixtures";

describe("preview history persistence and privacy", () => {
  test("seeds only missing storage, persists deletion through restart, and resets only explicitly", async () => {
    const storage = new MemoryStorage();
    const preview = createPreviewService(storage);
    const initial = await preview.getHistory();
    expect(initial.total).toBeGreaterThan(0);
    expect(
      initial.items.every(
        (s) => s.inference.mode === "mock" && s.inference.model === null,
      ),
    ).toBe(true);
    for (const scan of initial.items) await preview.deleteScan(scan.id);
    const restarted = createPreviewService(storage);
    expect((await restarted.getHistory()).items).toEqual([]);
    await expect(restarted.getScan(initial.items[0]!.id)).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
    await restarted.reset();
    expect((await restarted.getHistory()).total).toBe(initial.total);
  });

  test("preview analysis stores only mock assessment data, never the capture URI or bytes", async () => {
    const storage = new MemoryStorage();
    const preview = createPreviewService(storage);
    const photo = {
      uri: "file:///private/secret-capture.jpg?private-token",
      width: 400,
      height: 300,
    };
    const stored = await preview.analysePhoto(photo);
    expect(stored.inference).toEqual({
      mode: "mock",
      model: null,
      duration_ms: 0,
    });
    expect(await createPreviewService(storage).getScan(stored.id)).toEqual(
      stored,
    );
    const allWrites = JSON.stringify(storage.writes);
    expect(allWrites).not.toContain(photo.uri);
    expect(allWrites).not.toContain("private-token");
    expect(
      Object.keys(
        JSON.parse(storage.values.get(PREVIEW_HISTORY_KEY)!)[0],
      ).sort(),
    ).toEqual(Object.keys(scanFixture()).sort());
    await expect(preview.health()).rejects.toMatchObject({
      code: "PREVIEW_MODE",
    });
  });

  test("serializes overlapping preview mutations without losing the second record", async () => {
    const storage = new MemoryStorage();
    const preview = createPreviewService(storage);
    const before = (await preview.getHistory()).total;
    const photo = { uri: "file:///temp/photo.jpg", width: 200, height: 200 };
    const [one, two] = await Promise.all([
      preview.analysePhoto(photo),
      preview.analysePhoto(photo),
    ]);
    expect(one.id).not.toBe(two.id);
    expect((await preview.getHistory()).total).toBe(before + 2);
    expect(await preview.getScan(one.id)).toEqual(one);
    expect(await preview.getScan(two.id)).toEqual(two);
  });

  test.each([
    ["invalid JSON", "not-json"],
    ["non-array", "{}"],
    ["incomplete record", JSON.stringify([{}])],
    ["model-mode record", JSON.stringify([scanFixture()])],
  ])(
    "corrupt/non-preview storage fails without restoring records: %s",
    async (_label, raw) => {
      const storage = new MemoryStorage();
      storage.values.set(PREVIEW_HISTORY_KEY, raw);
      await expect(
        createPreviewService(storage).getHistory(),
      ).rejects.toMatchObject({ code: "PREVIEW_STORAGE" });
      expect(storage.values.get(PREVIEW_HISTORY_KEY)).toBe(raw);
      expect(storage.writes).toEqual([]);
    },
  );

  test("a failed local write surfaces rather than reporting a saved result", async () => {
    const storage = new MemoryStorage();
    storage.values.set(PREVIEW_HISTORY_KEY, "[]");
    storage.setItem = async () => {
      throw new Error("storage unavailable");
    };
    await expect(
      createPreviewService(storage).analysePhoto({
        uri: "file:///temp/photo.jpg",
        width: 200,
        height: 200,
      }),
    ).rejects.toThrow("storage unavailable");
    expect(storage.values.get(PREVIEW_HISTORY_KEY)).toBe("[]");
  });
});

describe("settings and API/preview isolation", () => {
  test("persists sanitized settings independently of preview history", async () => {
    const storage = new MemoryStorage();
    await createPreviewService(storage).getHistory();
    const history = storage.values.get(PREVIEW_HISTORY_KEY);
    const settingsWithExtraData = {
      mode: "api" as const,
      backendUrl: " https://backend.example.test/ ",
      photoUri: "file:///private/photo.jpg",
    };
    await saveSettings(storage, settingsWithExtraData);
    expect(await readSettings(storage, defaultSettings())).toEqual({
      mode: "api",
      backendUrl: "https://backend.example.test",
      appearance: "light",
      savePhotos: true,
      keepHistory: "all",
    });
    expect(storage.values.get(PREVIEW_HISTORY_KEY)).toBe(history);
    expect(storage.values.get(SETTINGS_KEY)).not.toContain("photoUri");
    await saveSettings(storage, {
      mode: "preview",
      backendUrl: "http://localhost:8000",
    });
    expect(storage.values.get(PREVIEW_HISTORY_KEY)).toBe(history);
  });

  test("stores the appearance setting and reads old settings without it", async () => {
    const storage = new MemoryStorage();
    await saveSettings(storage, {
      mode: "preview",
      backendUrl: "http://localhost:8000",
      appearance: "dark",
    });
    expect(await readSettings(storage, defaultSettings())).toMatchObject({
      appearance: "dark",
    });
    storage.values.set(
      SETTINGS_KEY,
      JSON.stringify({
        mode: "api",
        backendUrl: "https://backend.example.test",
      }),
    );
    expect(await readSettings(storage, defaultSettings())).toEqual({
      mode: "api",
      backendUrl: "https://backend.example.test",
      appearance: "light",
      savePhotos: true,
      keepHistory: "all",
    });
    await saveSettings(storage, {
      mode: "preview",
      backendUrl: "http://localhost:8000",
      appearance: "purple" as "light",
    });
    expect(await readSettings(storage, defaultSettings())).toMatchObject({
      appearance: "light",
    });
  });

  test("stores photo and history settings, tolerating old or invalid values", async () => {
    const storage = new MemoryStorage();
    await saveSettings(storage, {
      ...defaultSettings(),
      savePhotos: false,
      keepHistory: "200",
    });
    expect(await readSettings(storage, defaultSettings())).toMatchObject({
      savePhotos: false,
      keepHistory: "200",
    });
    storage.values.set(
      SETTINGS_KEY,
      JSON.stringify({
        mode: "preview",
        backendUrl: "http://localhost:8000",
        appearance: "dark",
        savePhotos: "yes",
        keepHistory: "7",
      }),
    );
    expect(await readSettings(storage, defaultSettings())).toMatchObject({
      appearance: "dark",
      savePhotos: true,
      keepHistory: "all",
    });
    expect(defaultSettings()).toMatchObject({
      savePhotos: true,
      keepHistory: "all",
    });
    expect(historyLimit("50")).toBe(50);
    expect(historyLimit("200")).toBe(200);
    expect(historyLimit("all")).toBeNull();
  });

  test("EXPO_PUBLIC_DEFAULT_MODE only sets a valid first-launch mode", async () => {
    expect(defaultSettings(undefined, "api").mode).toBe("api");
    expect(defaultSettings(undefined, "phone").mode).toBe("phone");
    expect(defaultSettings(undefined, "preview").mode).toBe("preview");
    expect(defaultSettings(undefined, "laptop").mode).toBe("preview");
    expect(defaultSettings(undefined, "").mode).toBe("preview");
    expect(defaultSettings().mode).toBe("preview");
    // Saved settings still win over the default.
    const storage = new MemoryStorage();
    await saveSettings(storage, {
      ...defaultSettings("http://localhost:8000"),
      mode: "preview",
    });
    expect(
      (await readSettings(storage, defaultSettings(undefined, "api"))).mode,
    ).toBe("preview");
  });

  test("invalid stored settings fall back safely and bad writes cannot replace valid settings", async () => {
    const storage = new MemoryStorage();
    const defaults = defaultSettings("http://localhost:8000");
    expect(defaults.mode).toBe("preview");
    for (const raw of [
      "not-json",
      "{}",
      JSON.stringify({ mode: "api", backendUrl: "javascript:bad" }),
    ]) {
      storage.values.set(SETTINGS_KEY, raw);
      expect(await readSettings(storage, defaults)).toEqual(defaults);
    }
    await saveSettings(storage, defaults);
    const previous = storage.values.get(SETTINGS_KEY);
    await expect(
      saveSettings(storage, {
        mode: "api",
        backendUrl: "http://user:secret@example.test",
      }),
    ).rejects.toThrow();
    expect(storage.values.get(SETTINGS_KEY)).toBe(previous);
  });

  test("server mock history is still API data and never merges or overwrites preview storage", async () => {
    const storage = new MemoryStorage();
    const preview = createPreviewService(storage);
    const before = await preview.getHistory();
    const serialized = storage.values.get(PREVIEW_HISTORY_KEY);
    const server = {
      ...scanFixture(),
      id: "server-record",
      inference: { mode: "mock", model: null, duration_ms: 0 },
    };
    let requests = 0;
    const api = createApiService("http://localhost:8000", {
      fetch: (async () => {
        requests++;
        return jsonResponse({
          items: [server],
          total: 1,
          limit: 20,
          offset: 0,
        });
      }) as typeof fetch,
    });
    expect((await api.getHistory()).items.map((s) => s.id)).toEqual([
      "server-record",
    ]);
    expect(storage.values.get(PREVIEW_HISTORY_KEY)).toBe(serialized);
    expect((await preview.getHistory()).items).toEqual(before.items);
    expect(requests).toBe(1);
  });
});
