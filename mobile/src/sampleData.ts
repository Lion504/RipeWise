import type { Facts, Guide, Produce, Scan } from "./types";

// Explicit preview fixtures. They never represent analysis of the user's photo.
const sampleTime = (minutesAgo: number) =>
  new Date(Date.now() - minutesAgo * 60000).toISOString();
export const sampleScans: Scan[] = [
  {
    id: "sample-ripe",
    created_at: sampleTime(6),
    status: "assessed",
    produce: "banana",
    ripeness: "ripe",
    visible_condition: "minor_defects",
    observations: [
      "The sample peel is mostly yellow.",
      "A few superficial scratches are visible in this example.",
    ],
    selection_note:
      "Example only: visible ripeness and condition are separate observations.",
    limitations: [
      "This is sample data, not an assessment of your photo.",
      "Firmness, internal quality and food safety cannot be established from a photo.",
    ],
    guide: { id: "banana-selection", version: "2" },
    inference: { mode: "mock", model: null, duration_ms: 0 },
  },
  {
    id: "sample-unclear",
    created_at: sampleTime(12),
    status: "unclear",
    produce: "banana",
    ripeness: null,
    visible_condition: null,
    observations: ["This example shows an unclear result."],
    selection_note: "Take a clearer photo in even light.",
    limitations: ["Sample data only. No photo was analysed."],
    guide: null,
    inference: { mode: "mock", model: null, duration_ms: 0 },
  },
  {
    id: "sample-unsupported",
    created_at: sampleTime(18),
    status: "unsupported",
    produce: null,
    ripeness: null,
    visible_condition: null,
    observations: ["This example shows an unsupported subject."],
    selection_note:
      "RipeWise currently supports bananas, apples, and tomatoes. Try a photo of one supported item.",
    limitations: ["Sample data only. No photo was analysed."],
    guide: null,
    inference: { mode: "mock", model: null, duration_ms: 0 },
  },
  {
    // An earlier scan of the same sample banana, so preview mode can show
    // Compare scans with a real change.
    id: "sample-turning",
    created_at: sampleTime(60 * 24 * 7),
    status: "assessed",
    produce: "banana",
    ripeness: "turning",
    visible_condition: "no_obvious_defects",
    observations: ["The sample peel is a mix of green and yellow."],
    selection_note:
      "Example only: an earlier sample scan of the same banana, before it ripened.",
    limitations: [
      "This is sample data, not an assessment of your photo.",
      "Firmness, internal quality and food safety cannot be established from a photo.",
    ],
    guide: { id: "banana-selection", version: "2" },
    inference: { mode: "mock", model: null, duration_ms: 0 },
  },
];
let sequence = 0;
export function newSampleScan(expectedProduce?: Produce): Scan {
  sequence += 1;
  const base =
    expectedProduce === "apple"
      ? {
          ...sampleScans[0]!,
          produce: "apple" as const,
          observations: [
            "The sample skin shows bright red color with light russeting.",
            "Surface is firm with no major bruises in this example.",
          ],
          selection_note:
            "Example only: ripe apple showing good color and visible firmness.",
          guide: { id: "apple-selection", version: "1" },
        }
      : expectedProduce === "tomato"
        ? {
            ...sampleScans[0]!,
            produce: "tomato" as const,
            observations: [
              "The sample skin shows full red color across the surface.",
              "Smooth skin with no deep cracks or visible lesions.",
            ],
            selection_note:
              "Example only: red tomato showing uniform color and intact skin.",
            guide: { id: "tomato-selection", version: "1" },
          }
        : sampleScans[0]!;
  return {
    ...base,
    id: `preview-${Date.now()}-${sequence}-${Math.random().toString(36).slice(2, 8)}`,
    created_at: new Date().toISOString(),
    observations: [...base.observations],
    limitations: [...base.limitations],
  };
}
export const sampleFacts: Facts = {
  produce: "banana",
  status: "cached",
  basis_g: 100,
  nutrients: {
    energy_kcal: 96,
    carbohydrates_g: 22,
    sugars_g: 17.2,
    fat_g: 0.2,
    protein_g: 1,
  },
  source: {
    provider: "fruityvice",
    url: "https://www.fruityvice.com/api/fruit/banana",
  },
  fetched_at: "2026-11-01T10:00:00Z",
  expires_at: "2026-11-02T10:00:00Z",
};
export const sampleGuide: Guide = {
  id: "banana-selection",
  version: "2",
  produce: "banana",
  title: "Banana appearance guide",
  points: [
    "Unripe: predominantly green or light green peel.",
    "Turning ripe: a clear mixture of green and yellow.",
    "Ripe: mostly yellow peel; limited brown spotting may be present.",
    "Overripe: extensive spotting or darkening consistent with advanced ripeness. Dark patches may also reflect damage.",
    "Ripeness and visible condition are different. Spotting alone does not establish decay.",
    "A photo cannot establish internal quality or food safety.",
  ],
  sources: [
    {
      title: "USDA banana colour guide",
      url: "https://www.ams.usda.gov/sites/default/files/media/Bananas_Visual_Aid%5B1%5D.pdf",
      accessed_at: "2026-11-01",
    },
    {
      title: "USDA banana inspection instructions",
      url: "https://www.ams.usda.gov/sites/default/files/media/Bananas_Inspection_Instructions%5B1%5D.pdf",
      accessed_at: "2026-11-01",
    },
  ],
};
