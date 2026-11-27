// Camera photos and their square crops are temporary files in the app's cache
// folder. The history keeps its own copy (photoStore), so these can go once the
// scan screens are done with them.

/** True for a file inside the cache folder; anything else is never deleted. */
export function isCacheFile(uri: string, cacheUri: string): boolean {
  const base = cacheUri.endsWith("/") ? cacheUri : `${cacheUri}/`;
  return uri.startsWith(base) && !uri.slice(base.length).includes("..");
}

/** Deletes a temporary photo; never throws and never touches files outside the cache folder. */
export function deleteTempPhoto(uri: string | undefined | null): void {
  if (!uri || !uri.startsWith("file://")) return;
  try {
    const fs = require("expo-file-system") as typeof import("expo-file-system");
    if (!isCacheFile(uri, fs.Paths.cache.uri)) return;
    const file = new fs.File(uri);
    if (file.exists) file.delete();
  } catch {
    // The system cleans the cache folder anyway.
  }
}
