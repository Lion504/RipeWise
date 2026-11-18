import { ALL_RIPENESS_STAGES, stagesFor } from "./stages";
import type { Condition, Produce, Ripeness, Scan } from "./types";

// Same label orders and wording as the backend compare_scans tool
// (backend/app/tools.py), so the app and the chat describe changes alike.
export const RIPENESS_ORDER: Ripeness[] = ALL_RIPENESS_STAGES;
export const CONDITION_ORDER: Condition[] = [
  "no_obvious_defects",
  "minor_defects",
  "major_defects",
  "possible_decay",
];

export type Comparison = {
  older: Scan;
  newer: Scan;
  sameProduce: boolean;
  produce: Produce | null;
  ripeness: string;
  condition: string;
};

function compareLabel<T extends string>(
  name: string,
  a: T | null,
  b: T | null,
  order: T[],
  words: [string, string],
): string {
  if (a === null || b === null) {
    const who =
      a === null && b === null
        ? "neither scan has a"
        : `the ${a === null ? "older" : "newer"} scan has no`;
    return `${name.charAt(0).toUpperCase()}${name.slice(1)} cannot be compared: ${who} ${name} label.`;
  }
  if (a === b) return `Both scans have the same ${name}.`;
  const steps = order.indexOf(b) - order.indexOf(a);
  const stage = Math.abs(steps) === 1 ? "stage" : "stages";
  return `The newer scan is ${Math.abs(steps)} ${stage} ${steps > 0 ? words[0] : words[1]}.`;
}

/** Compare two saved scans using their saved labels only, oldest first. */
export function compareScans(a: Scan, b: Scan): Comparison {
  const [older, newer] =
    Date.parse(a.created_at) <= Date.parse(b.created_at) ? [a, b] : [b, a];
  const sameProduce = older.produce !== null && older.produce === newer.produce;
  return {
    older,
    newer,
    sameProduce,
    produce: sameProduce ? older.produce : null,
    ripeness: sameProduce
      ? compareLabel(
          "ripeness",
          older.ripeness,
          newer.ripeness,
          stagesFor(older.produce),
          ["riper", "less ripe"],
        )
      : "Ripeness is not compared across different fruits.",
    condition:
      older.visible_condition === null || newer.visible_condition === null
        ? "Condition was not checked in both scans."
        : compareLabel(
            "visible condition",
            older.visible_condition,
            newer.visible_condition,
            CONDITION_ORDER,
            ["more visibly damaged", "less visibly damaged"],
          ),
  };
}

export function produceName(produce: Produce | null): string {
  return produce ? produce.charAt(0).toUpperCase() + produce.slice(1) : "Item";
}
