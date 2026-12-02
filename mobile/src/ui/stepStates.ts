export type StepState = "done" | "current" | "later";

/**
 * The state of each step row. `phase` is the panel's phase index. While the
 * model loads every row is later; once the result is in (`finished`) every row
 * is done.
 */
export function stepStates(
  phase: number,
  total: number,
  status: "loading" | "running" | "finished",
): StepState[] {
  return Array.from({ length: total }, (_, i): StepState => {
    if (status === "finished") return "done";
    if (status === "loading") return "later";
    if (i < phase) return "done";
    return i === phase ? "current" : "later";
  });
}
