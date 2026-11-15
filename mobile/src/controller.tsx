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
import {
  AppError,
  createApiService,
  createPreviewService,
  defaultSettings,
  normalizeBackendUrl,
  readSettings,
  saveSettings,
} from "./services";
import type { AppMode, RipeWiseService, Settings } from "./types";

type Controller = {
  ready: boolean;
  storageError: string | null;
  mode: AppMode;
  backendUrl: string;
  setMode(mode: AppMode): Promise<void>;
  setBackendUrl(url: string): Promise<void>;
  service: RipeWiseService;
  resetPreview(): Promise<void>;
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
  const setBackendUrl = useCallback(
    async (url: string) => update({ backendUrl: normalizeBackendUrl(url) }),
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
    [preview, settings],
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
  return (
    <Context.Provider
      value={{
        ready,
        storageError,
        mode: settings.mode,
        backendUrl: settings.backendUrl,
        setMode,
        setBackendUrl,
        service,
        resetPreview,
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
