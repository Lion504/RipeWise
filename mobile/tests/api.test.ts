import { describe, expect, test } from "bun:test";
import { installFormDataPatch } from "../node_modules/expo/src/winter/FormData";
import { convertFormDataAsync } from "../node_modules/expo/src/winter/fetch/convertFormData";
import {
  AppError,
  createApiService,
  normalizeBackendUrl,
} from "../src/services";
import type { Photo } from "../src/types";
import {
  factsFixture,
  guideFixture,
  jsonResponse,
  scanFixture,
} from "./fixtures";

describe("configured server requests", () => {
  test("uses the documented paths, page query, encoded ID and DELETE 204", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const responses = [
      jsonResponse({ status: "ok", model_mode: "model" }),
      jsonResponse({ items: [scanFixture()], total: 5, limit: 3, offset: 2 }),
      jsonResponse(scanFixture()),
      new Response(null, { status: 204 }),
      jsonResponse(factsFixture()),
      jsonResponse(guideFixture()),
    ];
    const fetcher = (async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return responses.shift()!;
    }) as typeof fetch;
    const service = createApiService(" http://192.168.1.20:8000/ ", {
      fetch: fetcher,
    });
    await service.health();
    await service.getHistory(3, 2);
    await service.getScan("id/with ?#");
    await service.deleteScan("id/with ?#");
    await service.getFacts();
    await service.getGuide();
    expect(calls.map((c) => [c.url, c.init.method ?? "GET"])).toEqual([
      ["http://192.168.1.20:8000/health", "GET"],
      ["http://192.168.1.20:8000/api/v1/scans?limit=3&offset=2", "GET"],
      ["http://192.168.1.20:8000/api/v1/scans/id%2Fwith%20%3F%23", "GET"],
      ["http://192.168.1.20:8000/api/v1/scans/id%2Fwith%20%3F%23", "DELETE"],
      ["http://192.168.1.20:8000/api/v1/facts/banana", "GET"],
      ["http://192.168.1.20:8000/api/v1/guides/banana", "GET"],
    ]);
  });

  test("supports dynamic produce parameter for facts and guides", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const responses = [
      jsonResponse(factsFixture()),
      jsonResponse(guideFixture()),
      jsonResponse(factsFixture()),
      jsonResponse(guideFixture()),
    ];
    const fetcher = (async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return responses.shift()!;
    }) as typeof fetch;
    const service = createApiService("http://192.168.1.20:8000", {
      fetch: fetcher,
    });
    await service.getFacts("apple");
    await service.getGuide("apple");
    await service.getFacts("tomato");
    await service.getGuide("tomato");
    expect(calls.map((c) => [c.url, c.init.method ?? "GET"])).toEqual([
      ["http://192.168.1.20:8000/api/v1/facts/apple", "GET"],
      ["http://192.168.1.20:8000/api/v1/guides/apple", "GET"],
      ["http://192.168.1.20:8000/api/v1/facts/tomato", "GET"],
      ["http://192.168.1.20:8000/api/v1/guides/tomato", "GET"],
    ]);
  });

  test.each(["Blob", "FileBlob"])(
    "native %s upload retains bytes through installed Expo multipart conversion",
    async (kind) => {
      // Use the installed Expo patch and converter, not an append-only FormData stub.
      class NativeFormDataBase {
        _parts: [string, unknown][] = [];
      }
      const ExpoFormData = installFormDataPatch(
        NativeFormDataBase as unknown as typeof FormData,
      );
      const original = globalThis.FormData;
      globalThis.FormData = ExpoFormData as unknown as typeof FormData;
      try {
        const blob = new Blob(["synthetic-photo-bytes"], { type: "image/png" });
        // expo-file-system File implements Blob but is not a Blob subclass.
        const image =
          kind === "Blob"
            ? blob
            : ({
                size: blob.size,
                type: blob.type,
                name: "item.png",
                bytes: async () => new Uint8Array(await blob.arrayBuffer()),
              } as unknown as Blob);
        let calls = 0;
        const fetcher = (async (url, init) => {
          calls++;
          expect(String(url)).toBe("http://localhost:8000/api/v1/scans");
          expect(init?.method).toBe("POST");
          expect(new Headers(init?.headers).has("Content-Type")).toBe(false);
          const form = init?.body as FormData;
          expect(form.get("image")).toBe(image);
          expect(form.get("expected_produce")).toBeNull();
          const encoded = await convertFormDataAsync(form, "test-boundary");
          const multipart = new TextDecoder().decode(encoded.body);
          expect(encoded.boundary).toBe("test-boundary");
          expect(multipart).toContain('name="image"; filename="item.png"');
          expect(multipart).toContain("content-type: image/png");
          expect(multipart).toContain("synthetic-photo-bytes");
          expect(multipart).not.toContain('name="expected_produce"');
          expect(multipart).not.toContain("file:///");
          return jsonResponse(scanFixture());
        }) as typeof fetch;
        const nativeUris: string[] = [];
        const result = await createApiService("http://localhost:8000", {
          fetch: fetcher,
          platform: "native",
          nativeFile: (uri) => {
            nativeUris.push(uri);
            return image;
          },
        }).analysePhoto({
          uri: "file:///temp/photo.png",
          width: 400,
          height: 300,
          mimeType: "image/png",
        });
        expect(nativeUris).toEqual(["file:///temp/photo.png"]);
        expect(calls).toBe(1);
        expect(result.id).toBe(scanFixture().id);

        // The old URI-object request would fail this exact installed conversion.
        const oldBody = new ExpoFormData();
        oldBody.append("image", {
          uri: "file:///temp/photo.png",
          type: "image/png",
          name: "item.png",
        });
        await expect(
          convertFormDataAsync(oldBody as unknown as FormData),
        ).rejects.toThrow("Unsupported FormDataPart implementation");
      } finally {
        globalThis.FormData = original;
      }
    },
  );

  test("native upload appends expected_produce when provided", async () => {
    let capturedProduce: FormDataEntryValue | null = null;
    const service = createApiService("http://localhost:8000", {
      platform: "native",
      nativeFile: () => new Blob(["bytes"]),
      fetch: (async (_url, init) => {
        const form = init?.body as FormData;
        capturedProduce = form.get("expected_produce");
        return jsonResponse(scanFixture());
      }) as typeof fetch,
    });
    await service.analysePhoto(
      {
        uri: "file:///photo.jpg",
        width: 400,
        height: 300,
        mimeType: "image/jpeg",
      },
      undefined,
      "tomato",
    );
    expect(capturedProduce).toBe("tomato");
  });

  test.each([
    [0, "INVALID_REQUEST"],
    [10485761, "IMAGE_TOO_LARGE"],
  ])("native %i-byte file is rejected before POST", async (size, code) => {
    let calls = 0;
    const service = createApiService("http://localhost:8000", {
      platform: "native",
      nativeFile: () => new Blob([new Uint8Array(size as number)]),
      fetch: (async () => {
        calls++;
        return jsonResponse(scanFixture());
      }) as typeof fetch,
    });
    await expect(
      service.analysePhoto({
        uri: "file:///temp/photo.jpg",
        width: 400,
        height: 300,
      }),
    ).rejects.toMatchObject({ code });
    expect(calls).toBe(0);
  });

  test("missing and unreadable native files fail safely without a network request", async () => {
    for (const reason of [
      new AppError(
        "INVALID_REQUEST",
        "This photo is no longer available. Take a new photo.",
      ),
      new Error("private filesystem path and read failure"),
    ]) {
      let calls = 0;
      const service = createApiService("http://localhost:8000", {
        platform: "native",
        nativeFile: async () => {
          throw reason;
        },
        fetch: (async () => {
          calls++;
          return jsonResponse(scanFixture());
        }) as typeof fetch,
      });
      const pending = service.analysePhoto({
        uri: "file:///temp/photo.jpg",
        width: 400,
        height: 300,
      });
      await expect(pending).rejects.toMatchObject({
        code: "INVALID_REQUEST",
        retryable: false,
      });
      await expect(pending).rejects.not.toThrow("private filesystem path");
      expect(calls).toBe(0);
    }
  });

  test("native cancellation before and during file preparation prevents POST", async () => {
    let reads = 0;
    let posts = 0;
    let finishRead!: (blob: Blob) => void;
    const service = createApiService("http://localhost:8000", {
      platform: "native",
      nativeFile: () => {
        reads++;
        return new Promise<Blob>((resolve) => {
          finishRead = resolve;
        });
      },
      fetch: (async () => {
        posts++;
        return jsonResponse(scanFixture());
      }) as typeof fetch,
    });
    const photo = { uri: "file:///temp/photo.jpg", width: 400, height: 300 };
    const cancelled = new AbortController();
    cancelled.abort();
    await expect(
      service.analysePhoto(photo, cancelled.signal),
    ).rejects.toMatchObject({ code: "CANCELLED" });
    expect(reads).toBe(0);
    const controller = new AbortController();
    const pending = service.analysePhoto(photo, controller.signal);
    expect(reads).toBe(1);
    controller.abort();
    finishRead(new Blob(["synthetic-photo-bytes"], { type: "image/jpeg" }));
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
    expect(posts).toBe(0);
  });

  test("rejects invalid photos and page inputs before a server request", async () => {
    let calls = 0;
    const service = createApiService("http://localhost:8000", {
      fetch: (async () => {
        calls++;
        throw new Error("Unexpected fetch");
      }) as typeof fetch,
    });
    for (const photo of [
      { uri: "", width: 400, height: 300 },
      { uri: "file:///photo.jpg", width: 0, height: 300 },
      { uri: "file:///photo.jpg", width: 5000, height: 5000 },
      {
        uri: "file:///photo.gif",
        width: 400,
        height: 300,
        mimeType: "image/gif",
      },
    ])
      await expect(service.analysePhoto(photo as Photo)).rejects.toThrow();
    await expect(service.getHistory(101, 0)).rejects.toThrow();
    await expect(service.getHistory(20, -1)).rejects.toThrow();
    expect(calls).toBe(0);
  });

  test("web photo bytes over 10 MiB are rejected before the upload endpoint", async () => {
    const calls: string[] = [];
    const fetcher = (async (url) => {
      calls.push(String(url));
      return new Response(
        new Blob([new Uint8Array(10485761)], { type: "image/jpeg" }),
      );
    }) as typeof fetch;
    const service = createApiService("http://localhost:8000", {
      fetch: fetcher,
      platform: "web",
    });
    await expect(
      service.analysePhoto({
        uri: "blob:local-photo",
        width: 400,
        height: 300,
      }),
    ).rejects.toMatchObject({ code: "IMAGE_TOO_LARGE" });
    expect(calls).toEqual(["blob:local-photo"]);
  });
});

describe("failure and manual retry boundaries", () => {
  test("a retryable 503 does not retry or substitute demo and a second call is explicit", async () => {
    let calls = 0;
    const service = createApiService("http://localhost:8000", {
      fetch: (async () => {
        calls++;
        return calls === 1
          ? jsonResponse(
              {
                error: {
                  code: "MODEL_UNAVAILABLE",
                  message: "private traceback secret",
                  retryable: true,
                },
              },
              503,
            )
          : jsonResponse(scanFixture());
      }) as typeof fetch,
    });
    const first = service.getScan("record");
    await expect(first).rejects.toMatchObject({
      code: "MODEL_UNAVAILABLE",
      retryable: true,
    });
    expect(calls).toBe(1);
    try {
      await first;
    } catch (error) {
      expect(String(error)).not.toContain("private traceback");
    }
    expect((await service.getScan("record")).inference.mode).toBe("model");
    expect(calls).toBe(2);
  });

  test("rejects malformed success/JSON and safe malformed errors without retry", async () => {
    for (const response of [
      jsonResponse({ status: "unclear" }),
      new Response("not-json"),
      new Response("private server failure", { status: 500 }),
    ]) {
      let calls = 0;
      const service = createApiService("http://localhost:8000", {
        fetch: (async () => {
          calls++;
          return response;
        }) as typeof fetch,
      });
      try {
        await service.getScan("record");
        throw new Error("Expected failure");
      } catch (error) {
        expect(String(error)).not.toContain("private server failure");
        expect(error).toHaveProperty("code");
      }
      expect(calls).toBe(1);
    }
  });

  test("network failure and pre-cancellation never silently contact a fallback service", async () => {
    let calls = 0;
    const service = createApiService("http://localhost:8000", {
      fetch: (async () => {
        calls++;
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    await expect(service.getFacts()).rejects.toMatchObject({
      code: "CONNECTION_ERROR",
      retryable: true,
    });
    const controller = new AbortController();
    controller.abort();
    await expect(service.health(controller.signal)).rejects.toMatchObject({
      code: "CANCELLED",
      retryable: false,
    });
    expect(calls).toBe(1);
  });

  test("timeout aborts one pending request, with no retry", async () => {
    let calls = 0;
    let aborted = false;
    const fetcher = ((_url, init) =>
      new Promise((_resolve, reject) => {
        calls++;
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("Aborted", "AbortError"));
        });
      })) as typeof fetch;
    await expect(
      createApiService("http://localhost:8000", {
        fetch: fetcher,
        timeoutMs: 5,
      }).health(),
    ).rejects.toMatchObject({ code: "TIMEOUT", retryable: true });
    expect(calls).toBe(1);
    expect(aborted).toBe(true);
  });

  test("in-flight user cancellation is distinct from a timeout", async () => {
    const controller = new AbortController();
    let calls = 0;
    const fetcher = ((_url, init) =>
      new Promise((_resolve, reject) => {
        calls++;
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        );
      })) as typeof fetch;
    const pending = createApiService("http://localhost:8000", {
      fetch: fetcher,
    }).getFacts(controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({
      code: "CANCELLED",
      retryable: false,
    });
    expect(calls).toBe(1);
  });

  test("photo timeout uses the scan deadline and warns to check history before resending", async () => {
    const calls: string[] = [];
    const fetcher = ((url, init) => {
      calls.push(String(url));
      if (String(url) === "blob:local-photo")
        return Promise.resolve(
          new Response(new Blob(["image"], { type: "image/jpeg" })),
        );
      return new Promise((_resolve, reject) =>
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("Aborted", "AbortError")),
        ),
      );
    }) as typeof fetch;
    const service = createApiService("http://localhost:8000", {
      fetch: fetcher,
      timeoutMs: 1000,
      scanTimeoutMs: 5,
      platform: "web",
    });
    try {
      await service.analysePhoto({
        uri: "blob:local-photo",
        width: 400,
        height: 300,
      });
      throw new Error("Expected timeout");
    } catch (error) {
      expect(error).toMatchObject({ code: "TIMEOUT", retryable: true });
      expect(String(error)).toContain("History");
    }
    expect(calls).toEqual([
      "blob:local-photo",
      "http://localhost:8000/api/v1/scans",
    ]);
  });
});

describe("backend address boundary", () => {
  test("normalizes a clean HTTP(S) origin", () => {
    expect(normalizeBackendUrl(" http://192.168.1.20:8000/ ")).toBe(
      "http://192.168.1.20:8000",
    );
    expect(normalizeBackendUrl("https://backend.example.test/")).toBe(
      "https://backend.example.test",
    );
  });
  test.each([
    "",
    "localhost:8000",
    "ftp://example.test",
    "http://user:secret@example.test",
    "https://example.test/api",
    "https://example.test?key=secret",
    "https://example.test#part",
  ])("rejects unsafe/misconfigured origin %s", (value) => {
    expect(() => normalizeBackendUrl(value)).toThrow();
  });
});
