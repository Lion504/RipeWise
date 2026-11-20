import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { deletePhoto, savePhoto } from "./photoStore";
import {
  AppError,
  createApiService,
  createPreviewService,
  defaultSettings,
  deleteAllScans,
  historyLimit,
  normalizeBackendUrl,
  pruneHistory,
  readSettings,
  saveSettings,
} from "./services";
import type {
  Appearance,
  AppMode,
  KeepHistory,
  RipeWiseService,
  Settings,
} from "./types";

type Controller = {
  ready: boolean;
  storageError: string | null;
  mode: AppMode;
  backendUrl: string;
  setMode(mode: AppMode): Promise<void>;
  appearance: Appearance;
  setAppearance(appearance: Appearance): Promise<void>;
  setBackendUrl(url: string): Promise<void>;
  service: RipeWiseService;
  resetPreview(): Promise<void>;
  deleteAllScans(): Promise<number>;
  savePhotos: boolean;
  setSavePhotos(value: boolean): Promise<void>;
  keepHistory: KeepHistory;
  setKeepHistory(value: KeepHistory): Promise<void>;
  /**
   * Call after a new scan has been saved by the service. Keeps a local copy of
   * the photo when "Save photos with scans" is on (`photoUri` is a file URI, or
   * null when there is none), then deletes scans older than the "Keep history"
   * limit. Never throws: a failure here must not change the result.
   */
  recordScan(scanId: string, photoUri: string | null): Promise<void>;
};
const Context = createContext<Controller | null>(null);
const initial = defaultSettings(process.env.EXPO_PUBLIC_API_URL);
export function AppProvider({ children }: React.PropsWithChildren) {
  const [settings, setSettings] = useState<Settings>(initial);
  const current = useRef(settings);
  const pending = useRef(Promise.resolve());
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const preview = useMemo(() => createPreviewService(AsyncStorage), []);
  useEffect(() => {
    let active = true;
    readSettings(AsyncStorage, initial)
      .then((value) => {
        if (active) {
          current.current = value;
          setSettings(value);
        }
      })
      .catch(() => {
        if (active)
          setStorageError(
            "Device storage is unavailable. Your preferences could not be restored.",
          );
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const update = useCallback((patch: Partial<Settings>) => {
    const run = pending.current.then(async () => {
      const next = { ...current.current, ...patch };
      try {
        await saveSettings(AsyncStorage, next);
      } catch {
        throw new AppError(
          "STORAGE_ERROR",
          "Could not save this setting. Please try again.",
        );
      }
      current.current = next;
      setSettings(next);
      setStorageError(null);
    });
    pending.current = run.catch(() => {});
    return run;
  }, []);
  const setMode = useCallback((mode: AppMode) => update({ mode }), [update]);
  const setAppearance = useCallback(
    (appearance: Appearance) => update({ appearance }),
    [update],
  );
  const setBackendUrl = useCallback(
    async (url: string) => update({ backendUrl: normalizeBackendUrl(url) }),
    [update],
  );
  const setSavePhotos = useCallback(
    (savePhotos: boolean) => update({ savePhotos }),
    [update],
  );
  const setKeepHistory = useCallback(
    (keepHistory: KeepHistory) => update({ keepHistory }),
    [update],
  );
  const service = useMemo(
    () =>
      settings.mode === "preview"
        ? preview
        : createApiService(settings.backendUrl, {
            platform: Platform.OS === "web" ? "web" : "native",
            scanTimeoutMs: 180000,
          }),
    // Depend on the service-relevant fields only: an appearance change must not
    // rebuild the service (and abort a running scan).
    [preview, settings.mode, settings.backendUrl],
  );
  const resetPreview = useCallback(async () => {
    try {
      await preview.reset();
    } catch {
      throw new AppError(
        "STORAGE_ERROR",
        "Could not reset sample history. Please try again.",
      );
    }
  }, [preview]);
  const deleteAll = useCallback(
    () => deleteAllScans(service, deletePhoto),
    [service],
  );
  const recordScan = useCallback(
    async (scanId: string, photoUri: string | null) => {
      if (photoUri && current.current.savePhotos)
        await savePhoto(scanId, photoUri).catch(() => undefined);
      await pruneHistory(
        service,
        historyLimit(current.current.keepHistory),
        deletePhoto,
      ).catch(() => undefined);
    },
    [service],
  );
  return (
    <Context.Provider
      value={{
        ready,
        storageError,
        mode: settings.mode,
        backendUrl: settings.backendUrl,
        appearance: settings.appearance,
        setMode,
        setAppearance,
        setBackendUrl,
        service,
        resetPreview,
        deleteAllScans: deleteAll,
        savePhotos: settings.savePhotos,
        setSavePhotos,
        keepHistory: settings.keepHistory,
        setKeepHistory,
        recordScan,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useAppController(): Controller {
  const value = useContext(Context);
  if (!value) throw new Error("AppProvider is required");
  return value;
}
