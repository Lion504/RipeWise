export type AppMode = "preview" | "api" | "phone";
export type Appearance = "light" | "dark" | "system";
export type KeepHistory = "50" | "200" | "all";
export type Settings = {
  mode: AppMode;
  backendUrl: string;
  appearance: Appearance;
  /** Keep a copy of each new scan photo on this phone. */
  savePhotos: boolean;
  /** How many of the newest scans to keep. */
  keepHistory: KeepHistory;
};
export type Ripeness = "unripe" | "turning" | "ripe" | "overripe";
export type Condition =
  "no_obvious_defects" | "minor_defects" | "major_defects" | "possible_decay";
export type Produce = "banana" | "apple" | "tomato";
export type Scan = {
  id: string;
  created_at: string;
  status: "assessed" | "unclear" | "unsupported";
  produce: Produce | null;
  ripeness: Ripeness | null;
  visible_condition: Condition | null;
  observations: string[];
  selection_note: string;
  limitations: string[];
  guide: { id: string; version: string } | null;
  inference: {
    mode: "model" | "mock";
    model: string | null;
    duration_ms: number;
  };
};
export type ScanPage = {
  items: Scan[];
  total: number;
  limit: number;
  offset: number;
};
export type Photo = {
  uri: string;
  width: number;
  height: number;
  mimeType?: "image/jpeg" | "image/png";
};
export type Facts = {
  produce: Produce;
  status: "live" | "cached" | "stale" | "unavailable";
  basis_g: 100;
  nutrients: {
    energy_kcal: number;
    fat_g: number;
    sugars_g: number;
    carbohydrates_g: number;
    protein_g: number;
  } | null;
  source: { provider: string; url: string };
  fetched_at: string | null;
  expires_at: string | null;
};
export type Guide = {
  id: string;
  version: string;
  produce: Produce;
  title: string;
  points: string[];
  sources: { title: string; url: string; accessed_at: string }[];
};
export type Health = { status: "ok"; model_mode: "mock" | "model" };
export interface RipeWiseService {
  health(signal?: AbortSignal): Promise<Health>;
  analysePhoto(
    photo: Photo,
    signal?: AbortSignal,
    expectedProduce?: Produce,
  ): Promise<Scan>;
  getHistory(
    limit?: number,
    offset?: number,
    signal?: AbortSignal,
  ): Promise<ScanPage>;
  getScan(id: string, signal?: AbortSignal): Promise<Scan>;
  deleteScan(id: string, signal?: AbortSignal): Promise<void>;
  getFacts(
    produce?: Produce | AbortSignal,
    signal?: AbortSignal,
  ): Promise<Facts>;
  getGuide(
    produce?: Produce | AbortSignal,
    signal?: AbortSignal,
  ): Promise<Guide>;
}
export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}
