import type { Produce, Ripeness } from "./types";

export const ALL_RIPENESS_STAGES: Ripeness[] = [
  "unripe",
  "turning",
  "ripe",
  "overripe",
];

// Ripeness stages each fruit's model can report, in ripening order.
export const RIPENESS_STAGES: Record<Produce, Ripeness[]> = {
  banana: ["unripe", "turning", "ripe", "overripe"],
  apple: ["unripe", "turning", "ripe"],
  tomato: ["unripe", "ripe"],
};

/** Stages for one fruit; unknown or missing produce shows all four. */
export function stagesFor(produce: Produce | null | undefined): Ripeness[] {
  return produce ? RIPENESS_STAGES[produce] : ALL_RIPENESS_STAGES;
}
