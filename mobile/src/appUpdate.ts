const REPO_URL = "https://github.com/Lion504/RipeWise/releases/";
const LATEST_API =
  "https://api.github.com/repos/Lion504/RipeWise/releases/latest";
const LATEST_PAGE = `${REPO_URL}latest`;
// Only a plain release page of this repository is opened; anything else falls
// back to the fixed page.
const RELEASE_PAGE =
  /^https:\/\/github\.com\/Lion504\/RipeWise\/releases\/tag\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export type UpdateResult =
  | { status: "latest" }
  | { status: "available"; version: string; url: string }
  | { status: "unavailable" };

export type UpdateFetch = (
  url: string,
  init: {
    method: "GET";
    headers: Record<string, string>;
    credentials: "omit";
    signal: AbortSignal;
  },
) => Promise<{ status: number; json(): Promise<unknown> }>;

/** Dotted numeric parts of a version, or null if it is not a plain version. */
function parts(value: string): number[] | null {
  const text = value.startsWith("v") ? value.slice(1) : value;
  // At most nine digits a part, so the numbers stay exact.
  if (!/^\d{1,9}(\.\d{1,9})*$/.test(text)) return null;
  return text.split(".").map(Number);
}

/** Negative, zero or positive like a comparator; null if either is invalid. */
export function compareVersions(a: string, b: string): number | null {
  const left = parts(a);
  const right = parts(b);
  if (!left || !right) return null;
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

/**
 * Asks GitHub for the latest release. The request carries only an Accept
 * header: no token, no cookies, no query string and no device or user data.
 */
export async function checkForUpdate({
  fetch,
  currentVersion,
  signal,
  timeoutMs = 10000,
}: {
  fetch: UpdateFetch;
  currentVersion: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<UpdateResult> {
  const unavailable: UpdateResult = { status: "unavailable" };
  if (signal?.aborted) return unavailable;
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs);
  signal?.addEventListener("abort", stop);
  try {
    const response = await fetch(LATEST_API, {
      method: "GET",
      headers: { Accept: "application/vnd.github+json" },
      credentials: "omit",
      signal: controller.signal,
    });
    if (response.status !== 200) return unavailable;
    const body = (await response.json()) as {
      tag_name?: unknown;
      html_url?: unknown;
    } | null;
    const tag = body?.tag_name;
    if (typeof tag !== "string") return unavailable;
    const order = compareVersions(tag, currentVersion);
    if (order === null) return unavailable;
    if (order <= 0) return { status: "latest" };
    const link = body?.html_url;
    return {
      status: "available",
      version: tag.startsWith("v") ? tag.slice(1) : tag,
      url:
        typeof link === "string" &&
        RELEASE_PAGE.test(link) &&
        !link.includes("..")
          ? link
          : LATEST_PAGE,
    };
  } catch {
    return unavailable;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

export type UpdateRowState =
  { status: "idle" } | { status: "checking" } | UpdateResult;

/** Title and sub-line of the Settings row for each state. */
export function updateRowText(
  state: UpdateRowState,
  appVersion: string,
): { title: string; sub: string } {
  const version = `Version ${appVersion}`;
  switch (state.status) {
    case "checking":
      return { title: "Checking for updates…", sub: version };
    case "latest":
      return { title: "You have the latest version", sub: version };
    case "available":
      return {
        title: `Version ${state.version} is available`,
        sub: "Tap to open the download page.",
      };
    case "unavailable":
      return {
        title: "Could not check for updates",
        sub: "Tap to try again.",
      };
    default:
      return { title: "Check for updates", sub: version };
  }
}
