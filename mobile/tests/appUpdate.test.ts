import { describe, expect, test } from "bun:test";
import {
  checkForUpdate,
  compareVersions,
  updateRowText,
  type UpdateFetch,
} from "../src/appUpdate";

const API = "https://api.github.com/repos/Lion504/RipeWise/releases/latest";
const FALLBACK = "https://github.com/Lion504/RipeWise/releases/latest";

function reply(status: number, body: unknown): UpdateFetch {
  return async () => ({ status, json: async () => body });
}

const run = (fetch: UpdateFetch, currentVersion = "1.0.0", extra = {}) =>
  checkForUpdate({ fetch, currentVersion, ...extra });

describe("compareVersions", () => {
  test("compares numerically, ignores a leading v and trailing zeros", () => {
    expect(compareVersions("1.0.10", "1.0.9")).toBeGreaterThan(0);
    expect(compareVersions("1.1", "1.1.0")).toBe(0);
    expect(compareVersions("v2.0.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "v1.0.1")).toBeLessThan(0);
  });
  test("treats anything else as invalid", () => {
    for (const bad of ["", "v", "1.x", "1..2", "1.0-beta", "V1.0", "vv1", " 1"])
      expect(compareVersions(bad, "1.0")).toBeNull();
    expect(compareVersions("1.0", "latest")).toBeNull();
  });
  test("a part with more than nine digits is not a version", () => {
    const huge = "9".repeat(400);
    expect(compareVersions(huge, huge)).toBeNull();
    expect(compareVersions("1.1234567890", "1.0")).toBeNull();
    expect(compareVersions("1.123456789", "1.0")).toBeGreaterThan(0);
  });
});

describe("checkForUpdate", () => {
  test("newer release with a v prefix is available", async () => {
    const url = "https://github.com/Lion504/RipeWise/releases/tag/v1.2.0";
    expect(
      await run(reply(200, { tag_name: "v1.2.0", html_url: url })),
    ).toEqual({ status: "available", version: "1.2.0", url });
  });
  test("same and older versions are latest", async () => {
    expect(await run(reply(200, { tag_name: "v1.0.0" }))).toEqual({
      status: "latest",
    });
    expect(await run(reply(200, { tag_name: "0.9.0" }))).toEqual({
      status: "latest",
    });
  });
  test("1.0.10 is newer than 1.0.9", async () => {
    const result = await run(reply(200, { tag_name: "1.0.10" }), "1.0.9");
    expect(result.status).toBe("available");
  });
  test("404 and 403 are unavailable", async () => {
    expect(await run(reply(404, { message: "Not Found" }))).toEqual({
      status: "unavailable",
    });
    expect(await run(reply(403, { tag_name: "9.9.9" }))).toEqual({
      status: "unavailable",
    });
  });
  test("network error is unavailable", async () => {
    const fail: UpdateFetch = async () => {
      throw new TypeError("Network request failed");
    };
    expect(await run(fail)).toEqual({ status: "unavailable" });
  });
  test("timeout aborts the request and is unavailable", async () => {
    let aborted = false;
    const hang: UpdateFetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => {
          aborted = true;
          reject(new Error("aborted"));
        });
      });
    expect(await run(hang, "1.0.0", { timeoutMs: 20 })).toEqual({
      status: "unavailable",
    });
    expect(aborted).toBe(true);
  });
  test("a huge release number is not offered as an update", async () => {
    const tag = `v${"9".repeat(400)}`;
    expect(await run(reply(200, { tag_name: tag }))).toEqual({
      status: "unavailable",
    });
  });
  test("a signal that is already aborted sends no request", async () => {
    const controller = new AbortController();
    controller.abort();
    let calls = 0;
    const count: UpdateFetch = async () => {
      calls += 1;
      return { status: 200, json: async () => ({ tag_name: "v9.0.0" }) };
    };
    const result = await run(count, "1.0.0", { signal: controller.signal });
    expect(result).toEqual({ status: "unavailable" });
    expect(calls).toBe(0);
  });
  test("an aborted signal cancels the request", async () => {
    const controller = new AbortController();
    const hang: UpdateFetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(new Error("x")));
      });
    const pending = run(hang, "1.0.0", { signal: controller.signal });
    controller.abort();
    expect((await pending).status).toBe("unavailable");
  });
  test("invalid JSON is unavailable", async () => {
    const bad: UpdateFetch = async () => ({
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    });
    expect(await run(bad)).toEqual({ status: "unavailable" });
  });
  test("missing or non-version tag_name is unavailable", async () => {
    for (const body of [
      {},
      null,
      { tag_name: 5 },
      { tag_name: "nightly" },
      { tag_name: "1.2.3-rc1" },
    ])
      expect(await run(reply(200, body))).toEqual({ status: "unavailable" });
  });
  test("an html_url that is not a plain release page of this repository falls back to the fixed page", async () => {
    for (const html_url of [
      "https://evil.example/Lion504/RipeWise/releases/tag/v2",
      "https://github.com/Other/Repo/releases/tag/v2",
      "http://github.com/Lion504/RipeWise/releases/tag/v2",
      "https://github.com/Lion504/RipeWise/releases/../../evil",
      "https://github.com/Lion504/RipeWise/releases/tag/..",
      "https://github.com/Lion504/RipeWise/releases/tag/.",
      "https://github.com/Lion504/RipeWise/releases/tag/-x",
      "https://github.com/Lion504/Other/releases/tag/v2",
      "https://github.com/Lion504/RipeWise/releases/tag/v2\n",
      "https://github.com/Lion504/RipeWise/releases/tag/%2e%2e/x",
      "https://github.com/Lion504/RipeWise/releases/tag/v2/../../../x",
      "https://github.com/Lion504/RipeWise/releases/tag/v2?x=1",
      undefined,
    ]) {
      expect(await run(reply(200, { tag_name: "v2.0.0", html_url }))).toEqual({
        status: "available",
        version: "2.0.0",
        url: FALLBACK,
      });
    }
  });
  test("request has only the Accept header and no credentials", async () => {
    let seen: { url: string; init: Parameters<UpdateFetch>[1] } | undefined;
    const spy: UpdateFetch = async (url, init) => {
      seen = { url, init };
      return { status: 200, json: async () => ({ tag_name: "1.0.0" }) };
    };
    await run(spy);
    expect(seen?.url).toBe(API);
    expect(seen?.url).not.toContain("?");
    expect(seen?.init.headers).toEqual({
      Accept: "application/vnd.github+json",
    });
    expect(seen?.init.credentials).toBe("omit");
    expect(seen?.init.method).toBe("GET");
    expect(Object.keys(seen?.init ?? {}).sort()).toEqual([
      "credentials",
      "headers",
      "method",
      "signal",
    ]);
  });
});

describe("updateRowText", () => {
  test("maps each state to the row text", () => {
    const v = "1.0.0";
    expect(updateRowText({ status: "idle" }, v)).toEqual({
      title: "Check for updates",
      sub: "Version 1.0.0",
    });
    expect(updateRowText({ status: "checking" }, v)).toEqual({
      title: "Checking for updates…",
      sub: "Version 1.0.0",
    });
    expect(updateRowText({ status: "latest" }, v)).toEqual({
      title: "You have the latest version",
      sub: "Version 1.0.0",
    });
    expect(
      updateRowText(
        { status: "available", version: "1.2.0", url: FALLBACK },
        v,
      ),
    ).toEqual({
      title: "Version 1.2.0 is available",
      sub: "Tap to open the download page.",
    });
    expect(updateRowText({ status: "unavailable" }, v)).toEqual({
      title: "Could not check for updates",
      sub: "Tap to try again.",
    });
  });
});
