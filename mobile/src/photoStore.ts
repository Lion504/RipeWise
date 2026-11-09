import type * as FileSystem from "expo-file-system";

// Scan photos stay on this phone. One JPEG per scan ID, in the app's private
// document storage. Nothing here is sent to the laptop.

const SAFE_SCAN_ID = /^[A-Za-z0-9_-]+$/;

export type PhotoFiles = {
  // URI of the folder that holds the photos, without a trailing slash.
  directory: string;
  ensureDirectory(): Promise<void>;
  exists(uri: string): boolean;
  copy(fromUri: string, toUri: string): Promise<void>;
  delete(uri: string): Promise<void>;
};

export type PhotoStore = {
  savePhoto(scanId: string, sourceUri: string): Promise<void>;
  photoUri(scanId: string): string | null;
  deletePhoto(scanId: string): Promise<void>;
};

export function createPhotoStore(files: PhotoFiles): PhotoStore {
  const pathFor = (scanId: string) => {
    if (!SAFE_SCAN_ID.test(scanId)) {
      throw new Error("Scan ID cannot be used as a photo file name.");
    }
    return `${files.directory}/${scanId}.jpg`;
  };
  return {
    async savePhoto(scanId, sourceUri) {
      const target = pathFor(scanId);
      await files.ensureDirectory();
      await files.copy(sourceUri, target);
    },
    photoUri(scanId) {
      if (!SAFE_SCAN_ID.test(scanId)) return null;
      const uri = pathFor(scanId);
      return files.exists(uri) ? uri : null;
    },
    async deletePhoto(scanId) {
      const uri = pathFor(scanId);
      await files.delete(uri);
    },
  };
}

// Built on first use, so importing this module never loads the native file
// system (the tests use an in-memory adapter instead).
function nativeFiles(): PhotoFiles {
  const fs = require("expo-file-system") as typeof FileSystem;
  const folder = new fs.Directory(fs.Paths.document, "scan-photos");
  return {
    directory: folder.uri,
    async ensureDirectory() {
      folder.create({ idempotent: true, intermediates: true });
    },
    exists(uri) {
      return new fs.File(uri).exists;
    },
    async copy(fromUri, toUri) {
      await new fs.File(fromUri).copy(new fs.File(toUri), { overwrite: true });
    },
    async delete(uri) {
      const file = new fs.File(uri);
      if (file.exists) file.delete();
    },
  };
}

const UNAVAILABLE = "Photo storage is unavailable on this device.";

// Photos are kept only on native platforms. Web has no private document
// directory here, so there it does nothing. Reads never throw: any failure
// reads as "no photo". Writes and deletes reject, and callers ignore that.
export function createDefaultPhotoStore(
  platformOS: string,
  makeFiles: () => PhotoFiles,
): PhotoStore {
  if (platformOS === "web") {
    return {
      async savePhoto() {},
      photoUri: () => null,
      async deletePhoto() {},
    };
  }
  let inner: PhotoStore | undefined;
  let unavailable = false;
  // Building the files is tried once; a failure is remembered.
  const current = (): PhotoStore => {
    if (inner) return inner;
    if (unavailable) throw new Error(UNAVAILABLE);
    try {
      inner = createPhotoStore(makeFiles());
      return inner;
    } catch {
      unavailable = true;
      throw new Error(UNAVAILABLE);
    }
  };
  return {
    async savePhoto(scanId, sourceUri) {
      return current().savePhoto(scanId, sourceUri);
    },
    photoUri(scanId) {
      try {
        return current().photoUri(scanId);
      } catch {
        return null;
      }
    },
    async deletePhoto(scanId) {
      return current().deletePhoto(scanId);
    },
  };
}

// react-native is read lazily, like expo-file-system, so tests can load this
// module without the native runtime.
function platformOS(): string {
  try {
    const { Platform } =
      require("react-native") as typeof import("react-native");
    return Platform.OS;
  } catch {
    return "unknown";
  }
}

let defaultStore: PhotoStore | undefined;
function store(): PhotoStore {
  defaultStore ??= createDefaultPhotoStore(platformOS(), nativeFiles);
  return defaultStore;
}

export function savePhoto(scanId: string, sourceUri: string): Promise<void> {
  return store().savePhoto(scanId, sourceUri);
}

export function photoUri(scanId: string): string | null {
  return store().photoUri(scanId);
}

export function deletePhoto(scanId: string): Promise<void> {
  return store().deletePhoto(scanId);
}
