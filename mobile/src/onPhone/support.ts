// Can this phone run the model? The rule comes from measurements on the test
// phone (Xiaomi MI 8, 6 GB): one scan keeps about 1.0 to 1.1 GB of memory in use
// (llama.cpp CLI peak, see local notes), so the phone needs at least three times
// that in total (Android, other apps and the camera need the rest), a 64-bit ARM
// processor (the native libraries are arm64 only) and Android.
export const MIN_RAM_BYTES = 3 * 1024 ** 3;
// Phones report slightly less than the nominal size (a "3 GB" phone shows
// about 2.8 GiB), so the check allows 5 percent.
const RAM_TOLERANCE = 0.95;

export type SupportInput = {
  os: string;
  cpuArchitectures: string[] | null;
  totalMemory: number | null;
};
export type Support =
  { supported: true } | { supported: false; reason: string };

export function checkSupport(input: SupportInput): Support {
  if (input.os !== "android")
    return {
      supported: false,
      reason: "The on-phone model runs on Android phones only.",
    };
  const archs = input.cpuArchitectures ?? [];
  if (!archs.some((a) => a === "arm64-v8a" || a === "arm64"))
    return {
      supported: false,
      reason: "This phone does not have a 64-bit ARM processor.",
    };
  if (
    input.totalMemory === null ||
    input.totalMemory < MIN_RAM_BYTES * RAM_TOLERANCE
  )
    return {
      supported: false,
      reason: "This phone has less than 3 GB of memory, which the model needs.",
    };
  return { supported: true };
}

/** Reads the real device. Never throws; an unreadable device counts as unsupported. */
export function deviceSupport(): Support {
  try {
    const { Platform } =
      require("react-native") as typeof import("react-native");
    const Device = require("expo-device") as typeof import("expo-device");
    return checkSupport({
      os: Platform.OS,
      cpuArchitectures: Device.supportedCpuArchitectures,
      totalMemory: Device.totalMemory,
    });
  } catch {
    return {
      supported: false,
      reason: "This phone could not be checked.",
    };
  }
}
