import type { Facts, Guide, Scan, StorageAdapter } from "../src/types";

// Synthetic contract fixtures; no model, provider or production-data claims.
export const scanFixture = (): Scan => ({
  id: "scan-fixture",
  created_at: "2026-11-01T10:00:00.000Z",
  status: "assessed",
  produce: "banana",
  ripeness: "ripe",
  visible_condition: "minor_defects",
  observations: ["Yellow peel with a superficial mark."],
  selection_note: "Visible ripeness and condition are separate observations.",
  limitations: ["Firmness and internal condition are unknown."],
  guide: { id: "banana-selection", version: "2" },
  inference: { mode: "model", model: "qwen3.5-0.8b", duration_ms: 1200 },
});

export const factsFixture = (): Facts => ({
  produce: "banana",
  status: "live",
  basis_g: 100,
  nutrients: {
    energy_kcal: 96,
    fat_g: 0.2,
    sugars_g: 17.2,
    carbohydrates_g: 22,
    protein_g: 1,
  },
  source: {
    provider: "fruityvice",
    url: "https://www.fruityvice.com/api/fruit/banana",
  },
  fetched_at: "2026-11-01T10:00:00.000Z",
  expires_at: "2026-11-02T10:00:00.000Z",
});

export const guideFixture = (): Guide => ({
  id: "banana-selection",
  version: "2",
  produce: "banana",
  title: "Fixture guide",
  points: ["Limited spotting can occur on a ripe banana."],
  sources: [
    {
      title: "Fixture source",
      url: "https://example.test/guide",
      accessed_at: "2026-11-01",
    },
  ],
});

export class MemoryStorage implements StorageAdapter {
  values = new Map<string, string>();
  writes: { key: string; value: string }[] = [];
  async getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.writes.push({ key, value });
    this.values.set(key, value);
  }
}

export const jsonResponse = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
