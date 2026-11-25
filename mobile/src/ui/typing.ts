/** Planning for the result lines typed on the analysing screen (pure). */
export const LINE_PAUSE_MS = 120;
export const HOLD_MS = 350;
/** Typed characters per line; the visible row ends in an ellipsis anyway. */
export const MAX_LINE_CHARS = 60;

const capped = (text: string) => text.slice(0, MAX_LINE_CHARS);

/** Typing speed and total time (about 1.1 s of typing, plus line pauses). */
export function typingPlan(lines: string[]) {
  const chars = lines.reduce((sum, text) => sum + capped(text).length, 0);
  const charMs = Math.min(14, Math.max(4, 1100 / Math.max(1, chars)));
  const total = chars * charMs + Math.max(0, lines.length - 1) * LINE_PAUSE_MS;
  return { charMs, total };
}

/** Time from the result arriving to opening Result (without the 300 ms fallback). */
export function handoffDelay(lines: string[], reduced: boolean) {
  return reduced ? 600 : Math.round(typingPlan(lines).total + HOLD_MS);
}

/** The text of each line visible after `elapsed` ms of typing. */
export function visibleLines(lines: string[], elapsed: number): string[] {
  const { charMs } = typingPlan(lines);
  let left = elapsed;
  return lines.map((line) => {
    const text = capped(line);
    if (left <= 0) return "";
    const count = Math.min(text.length, Math.floor(left / charMs));
    left -= text.length * charMs + LINE_PAUSE_MS;
    return text.slice(0, count);
  });
}
