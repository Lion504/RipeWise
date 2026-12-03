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
  createSuggestionWriter,
  type SuggestionWriter,
} from "./ideas/deviceSuggestion";
import { createOnPhoneScanner } from "./onPhone";
import { DownloadError } from "./onPhone/download";
import { createScannerHost, type HostState } from "./onPhone/host";
import { MODEL_TOTAL_BYTES } from "./onPhone/manifest";
import {
  deleteModel,
  modelDir,
  readModelStatus,
  startModelDownload,
} from "./onPhone/modelStore";
import { createPhoneService } from "./onPhone/phoneService";
import {
  modelUsable,
  scanModelLabel,
  shouldUseSample,
  stoppedProgress,
} from "./onPhone/modelState";
import { deviceSupport, type Support } from "./onPhone/support";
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

export type ModelState = {
  phase: "checking" | "absent" | "downloading" | "ready" | "error";
  doneBytes: number;
  totalBytes: number;
  /** All bytes are here and the files are being checked. */
  verifying: boolean;
  /** The model is here but a newer release replaced some of its files. */
  update?: boolean;
  /** For an update: doneBytes when its download first started, so progress counts from 0. */
  updateBase?: number;
  error?: string;
};
export type PhoneModel = {
  support: Support;
  model: ModelState;
  /** "loading" while a scan is waiting for the model to start. */
  loadState: HostState;
  /** Starts or resumes the download; `thenUse` switches to "On-device AI" when done. */
  startDownload(thenUse?: boolean): void;
  cancelDownload(): void;
  /** Deletes the downloaded model (and any partial download) and downloads it again. */
  redownload(): Promise<void>;
  /** A model is on the phone and can run scans: the current one, or an older complete one. */
  usable: boolean;
};

type Controller = {
  phone: PhoneModel;
  ready: boolean;
  storageError: string | null;
  mode: AppMode;
  backendUrl: string;
  setMode(mode: AppMode): Promise<void>;
  appearance: Appearance;
  setAppearance(appearance: Appearance): Promise<void>;
  setBackendUrl(url: string): Promise<void>;
  service: RipeWiseService;
  /**
   * The recipe suggestion sentence written by the on-device model (with a
   * memory of finished ones). Uses the model only if it is already loaded.
   */
  suggestions: SuggestionWriter;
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
const initial = defaultSettings(
  process.env.EXPO_PUBLIC_API_URL,
  process.env.EXPO_PUBLIC_DEFAULT_MODE,
);
export function AppProvider({ children }: React.PropsWithChildren) {
  const [settings, setSettings] = useState<Settings>(initial);
  const current = useRef(settings);
  const pending = useRef(Promise.resolve());
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);
  const preview = useMemo(() => createPreviewService(AsyncStorage), []);
  const support = useMemo(() => deviceSupport(), []);
  const [model, setModel] = useState<ModelState>({
    phase: "checking",
    doneBytes: 0,
    totalBytes: MODEL_TOTAL_BYTES,
    verifying: false,
  });
  const host = useMemo(
    () => createScannerHost(() => createOnPhoneScanner(modelDir())),
    [],
  );
  // Read by the phone service, so a scan is labelled with the model state at scan time.
  const modelRef = useRef(model);
  modelRef.current = model;
  const [loadState, setLoadState] = useState<HostState>("idle");
  useEffect(() => host.subscribe(setLoadState), [host]);
  const download = useRef<AbortController | null>(null);
  useEffect(() => {
    if (!support.supported) return;
    try {
      const status = readModelStatus();
      setModel((m) => ({
        ...m,
        phase: status.state === "ready" ? "ready" : "absent",
        doneBytes:
          MODEL_TOTAL_BYTES -
          (status.state === "ready" ? 0 : status.remainingBytes),
        update: status.state === "absent" && status.update,
      }));
    } catch {
      setModel((m) => ({ ...m, phase: "absent" }));
    }
  }, [support]);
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
  // Counts the user's own mode choices, so a finished download can tell
  // whether the user picked something else while it ran.
  const modeChoices = useRef(0);
  const setMode = useCallback(
    (mode: AppMode) => {
      modeChoices.current += 1;
      return update({ mode });
    },
    [update],
  );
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
  const phoneService = useMemo(
    () =>
      createPhoneService({
        storage: AsyncStorage,
        getScanner: () => host.get(),
        keepLimit: () => historyLimit(current.current.keepHistory),
        removePhoto: deletePhoto,
        modelLabel: () => scanModelLabel(modelRef.current),
      }),
    [host],
  );
  // Text for the recipe suggestion shares the loaded scan model; it never
  // loads the model itself (a second context would cost another 1 GB).
  const suggestions = useMemo(
    () =>
      createSuggestionWriter(async (request, signal) => {
        const scanner = host.loaded;
        return scanner ? scanner.writeText(request, signal) : null;
      }),
    [host],
  );
  // The model uses about 1 GB of memory: free it when the phone is not in use.
  useEffect(() => {
    if (settings.mode !== "phone") void host.release();
  }, [host, settings.mode]);
  const startDownload = useCallback(
    (thenUse = false) => {
      if (download.current || !support.supported) return;
      const abort = new AbortController();
      download.current = abort;
      const choicesAtStart = modeChoices.current;
      setModel((m) => ({
        ...m,
        phase: "downloading",
        verifying: false,
        error: undefined,
        // Kept over Pause, Resume and a failed try, so "of N MB" stays the same.
        updateBase: m.update ? (m.updateBase ?? m.doneBytes) : undefined,
      }));
      // Inside the chain, so a failure to start also resets the state below.
      Promise.resolve()
        .then(() =>
          startModelDownload(abort.signal, ({ doneBytes, totalBytes }) =>
            setModel((m) => ({
              ...m,
              doneBytes,
              totalBytes,
              verifying: doneBytes >= totalBytes,
            })),
          ),
        )
        .then(() => {
          setModel((m) => ({
            ...m,
            phase: "ready",
            verifying: false,
            update: false,
            updateBase: undefined,
          }));
          // The next scan loads the new files.
          void host.release().catch(() => undefined);
          // Switch only if the user has not chosen another mode meanwhile.
          if (thenUse && modeChoices.current === choicesAtStart)
            void update({ mode: "phone" });
        })
        .catch((error: unknown) => {
          const cancelled =
            error instanceof DownloadError && error.code === "CANCELLED";
          // What is really on the phone now; the last report may count a range
          // that was not kept.
          let diskDoneBytes: number | undefined;
          let complete = false;
          try {
            const status = readModelStatus();
            complete = status.state === "ready";
            diskDoneBytes =
              MODEL_TOTAL_BYTES -
              (status.state === "ready" ? 0 : status.remainingBytes);
          } catch {
            diskDoneBytes = undefined;
          }
          if (complete) {
            // The stop came after the last file was in place: the model is
            // complete. The mode is left alone, because the user stopped it.
            setModel((m) => ({
              ...m,
              phase: "ready",
              doneBytes: MODEL_TOTAL_BYTES,
              verifying: false,
              update: false,
              updateBase: undefined,
              error: undefined,
            }));
            void host.release().catch(() => undefined);
            return;
          }
          setModel((m) => ({
            ...m,
            phase: cancelled ? "absent" : "error",
            verifying: false,
            ...stoppedProgress({
              doneBytes: m.doneBytes,
              updateBase: m.updateBase,
              diskDoneBytes,
            }),
            error: cancelled
              ? undefined
              : error instanceof DownloadError
                ? error.message
                : "The download failed. Try again.",
          }));
        })
        .finally(() => {
          download.current = null;
        });
    },
    [support, update, host],
  );
  const cancelDownload = useCallback(() => download.current?.abort(), []);
  const redownload = useCallback(async () => {
    download.current?.abort();
    // Let the aborted download finish first, so it cannot recreate a .part file.
    while (download.current) await new Promise((r) => setTimeout(r, 50));
    await host.release();
    try {
      deleteModel();
    } catch {
      // A missing folder is fine; the download recreates it.
    }
    setModel((m) => ({
      ...m,
      phase: "absent",
      doneBytes: 0,
      verifying: false,
      error: undefined,
      update: false,
      updateBase: undefined,
    }));
    startDownload(true);
  }, [host, startDownload]);
  const usable = modelUsable(model);
  const phone = useMemo<PhoneModel>(
    () => ({
      support,
      model,
      loadState,
      startDownload,
      cancelDownload,
      redownload,
      usable,
    }),
    [
      support,
      model,
      loadState,
      startDownload,
      cancelDownload,
      redownload,
      usable,
    ],
  );
  // "On-device AI" cannot run on a phone that is not supported: use sample mode.
  // A missing or outdated model never changes the mode; the Scan screen shows it.
  useEffect(() => {
    if (
      shouldUseSample({
        ready,
        mode: settings.mode,
        supported: support.supported,
      })
    )
      void update({ mode: "preview" }).catch(() => undefined);
  }, [ready, settings.mode, support, update]);
  const service = useMemo(
    () =>
      settings.mode === "preview"
        ? preview
        : settings.mode === "phone"
          ? phoneService
          : createApiService(settings.backendUrl, {
              platform: Platform.OS === "web" ? "web" : "native",
              scanTimeoutMs: 180000,
            }),
    // Depend on the service-relevant fields only: an appearance change must not
    // rebuild the service (and abort a running scan).
    [preview, phoneService, settings.mode, settings.backendUrl],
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
        phone,
        ready,
        storageError,
        mode: settings.mode,
        backendUrl: settings.backendUrl,
        appearance: settings.appearance,
        setMode,
        setAppearance,
        setBackendUrl,
        service,
        suggestions,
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
