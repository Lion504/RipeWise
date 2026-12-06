import { describe, expect, test } from "bun:test";
import {
  lastSevenDays,
  localDayKey,
  scansOnDay,
  weekSummary,
} from "../src/historyDays";
import type { Scan } from "../src/types";
import { scanFixture as baseScan } from "./fixtures";

const scanFixture = (changes: Partial<Scan>): Scan => ({
  ...baseScan(),
  ...changes,
});

// Local times, so the expected days hold in any time zone.
const now = new Date(2026, 10, 20, 15, 0);
const at = (day: number, hour = 10) =>
  new Date(2026, 10, day, hour).toISOString();

describe("localDayKey and lastSevenDays", () => {
  test("uses the local calendar day", () => {
    expect(localDayKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  test("returns seven days ending today, oldest first", () => {
    const days = lastSevenDays(now).map(localDayKey);
    expect(days).toEqual([
      "2026-11-14",
      "2026-11-15",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
    ]);
  });
});

describe("weekSummary", () => {
  test("buckets scans by local day and counts ripe among assessed scans", () => {
    const scans = [
      scanFixture({ id: "a", created_at: at(20, 9), ripeness: "ripe" }),
      scanFixture({ id: "b", created_at: at(20, 18), ripeness: "turning" }),
      scanFixture({ id: "c", created_at: at(18), ripeness: "ripe" }),
      scanFixture({ id: "d", created_at: at(18), ripeness: null }),
      scanFixture({ id: "e", created_at: at(1), ripeness: "ripe" }),
    ];
    const week = weekSummary(scans, now);
    expect(week.total).toBe(4);
    expect(week.assessed).toBe(3);
    expect(week.ripe).toBe(2);
    expect(week.days[6]?.total).toBe(2);
    expect(week.days[4]?.total).toBe(2);
    expect(week.days[0]?.total).toBe(0);
  });

  test("ignores scans outside the seven days and invalid dates", () => {
    const week = weekSummary(
      [
        scanFixture({ created_at: at(10) }),
        scanFixture({ created_at: "not a date" }),
      ],
      now,
    );
    expect(week.total).toBe(0);
    expect(week.ripe).toBe(0);
  });
});

describe("scansOnDay", () => {
  test("returns only the scans saved on that local day", () => {
    const scans = [
      scanFixture({ id: "a", created_at: at(20, 9) }),
      scanFixture({ id: "b", created_at: at(19, 9) }),
    ];
    expect(scansOnDay(scans, "2026-11-19").map((scan) => scan.id)).toEqual([
      "b",
    ]);
  });
});
