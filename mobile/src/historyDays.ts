import type { Scan } from "./types";

export type DayBucket = {
  key: string;
  date: Date;
  total: number;
  /** Scans on this day that have a ripeness label. */
  assessed: number;
  /** Scans on this day labelled as the ripe stage. */
  ripe: number;
};

export type WeekSummary = {
  days: DayBucket[];
  total: number;
  assessed: number;
  ripe: number;
};

/** Local calendar day as YYYY-MM-DD. */
export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The last seven local days, oldest first, today last. */
export function lastSevenDays(now: Date): Date[] {
  return Array.from(
    { length: 7 },
    (_, i) =>
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i)),
  );
}

/** Counts saved scans per local day for the last seven days. */
export function weekSummary(scans: Scan[], now: Date): WeekSummary {
  const days: DayBucket[] = lastSevenDays(now).map((date) => ({
    key: localDayKey(date),
    date,
    total: 0,
    assessed: 0,
    ripe: 0,
  }));
  const byKey = new Map(days.map((day) => [day.key, day]));
  for (const scan of scans) {
    const time = Date.parse(scan.created_at);
    if (Number.isNaN(time)) continue;
    const day = byKey.get(localDayKey(new Date(time)));
    if (!day) continue;
    day.total += 1;
    if (scan.ripeness) {
      day.assessed += 1;
      if (scan.ripeness === "ripe") day.ripe += 1;
    }
  }
  return {
    days,
    total: days.reduce((sum, day) => sum + day.total, 0),
    assessed: days.reduce((sum, day) => sum + day.assessed, 0),
    ripe: days.reduce((sum, day) => sum + day.ripe, 0),
  };
}

/** Scans saved on one local day, newest first as given. */
export function scansOnDay(scans: Scan[], key: string): Scan[] {
  return scans.filter((scan) => {
    const time = Date.parse(scan.created_at);
    return !Number.isNaN(time) && localDayKey(new Date(time)) === key;
  });
}
