// Period-range math for the dashboard/trend/stats screens (MKB-009/010), timezone-aware
// per user (MKB-013) — built on timezone.ts, no I/O, easy to test in isolation.

import { zonedDateBoundary, zonedMonthBoundaries, zonedToday } from "./timezone";

export type PeriodUnit = "month" | "quarter" | "year";

export interface PeriodRange {
  from: Date;
  to: Date;
}

const DEFAULT_TIME_ZONE = "Asia/Tbilisi";
const DAY_MS = 86_400_000;

/** offset 0 = the current period, -1 = the one before it, +1 = the next one (not shown in the UI). */
export function periodRange(
  unit: PeriodUnit,
  offset: number,
  now = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
): PeriodRange {
  const today = zonedToday(timeZone, now);
  if (unit === "month") {
    const from = zonedDateBoundary(today.year, today.month + offset, 1, timeZone);
    const to = zonedDateBoundary(today.year, today.month + offset + 1, 1, timeZone);
    return { from, to };
  }
  if (unit === "quarter") {
    const quarterStartMonth = Math.floor((today.month - 1) / 3) * 3 + 1; // 1, 4, 7 or 10
    const from = zonedDateBoundary(today.year, quarterStartMonth + offset * 3, 1, timeZone);
    const to = zonedDateBoundary(today.year, quarterStartMonth + offset * 3 + 3, 1, timeZone);
    return { from, to };
  }
  const from = zonedDateBoundary(today.year + offset, 1, 1, timeZone);
  const to = zonedDateBoundary(today.year + offset + 1, 1, 1, timeZone);
  return { from, to };
}

/**
 * The user's calendar months covering [from, to), oldest first. Budgets are stored under each
 * month's start in the user's timezone, so these never depend on the server's own clock.
 */
export function monthsInRange(from: Date, to: Date, timeZone: string): PeriodRange[] {
  const months: PeriodRange[] = [];
  let month = zonedMonthBoundaries(from, timeZone);
  while (month.from < to) {
    months.push(month);
    // A day past the boundary is safely inside the next month.
    month = zonedMonthBoundaries(new Date(month.to.getTime() + DAY_MS), timeZone);
  }
  return months;
}

/** Start of the month before the one beginning at `monthFrom` — where its rollover comes from. */
export function previousMonthStart(monthFrom: Date, timeZone: string): Date {
  return zonedMonthBoundaries(new Date(monthFrom.getTime() - 1), timeZone).from;
}

/** The immediately preceding period of the same length, for period-over-period comparison. */
export function previousPeriodRange(
  unit: PeriodUnit,
  offset: number,
  now = new Date(),
  timeZone = DEFAULT_TIME_ZONE,
): PeriodRange {
  return periodRange(unit, offset - 1, now, timeZone);
}
