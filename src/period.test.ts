import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { monthsInRange, periodRange, previousMonthStart, previousPeriodRange } from "./period";

const TBILISI = "Asia/Tbilisi"; // fixed UTC+4, no DST — matches the function's own default
const NOW = new Date("2026-03-15T10:00:00Z"); // 2026-03-15 14:00 in Tbilisi

describe("periodRange", () => {
  it("returns the current calendar month at offset 0", () => {
    const { from, to } = periodRange("month", 0, NOW, TBILISI);
    expect(from.toISOString()).toBe("2026-02-28T20:00:00.000Z"); // 2026-03-01 00:00 +04:00
    expect(to.toISOString()).toBe("2026-03-31T20:00:00.000Z");
  });

  it("returns the previous calendar month at offset -1, across a year boundary", () => {
    const { from, to } = periodRange("month", -1, new Date("2026-01-15T10:00:00Z"), TBILISI);
    expect(from.toISOString()).toBe("2025-11-30T20:00:00.000Z");
    expect(to.toISOString()).toBe("2025-12-31T20:00:00.000Z");
  });

  it("returns the current calendar quarter at offset 0", () => {
    const { from, to } = periodRange("quarter", 0, NOW, TBILISI);
    expect(from.toISOString()).toBe("2025-12-31T20:00:00.000Z"); // 2026-01-01
    expect(to.toISOString()).toBe("2026-03-31T20:00:00.000Z"); // 2026-04-01
  });

  it("returns the previous quarter at offset -1, across a year boundary", () => {
    const { from, to } = periodRange("quarter", -1, new Date("2026-01-15T10:00:00Z"), TBILISI);
    expect(from.toISOString()).toBe("2025-09-30T20:00:00.000Z"); // 2025-10-01
    expect(to.toISOString()).toBe("2025-12-31T20:00:00.000Z"); // 2026-01-01
  });

  it("returns the current calendar year at offset 0", () => {
    const { from, to } = periodRange("year", 0, NOW, TBILISI);
    expect(from.toISOString()).toBe("2025-12-31T20:00:00.000Z"); // 2026-01-01
    expect(to.toISOString()).toBe("2026-12-31T20:00:00.000Z"); // 2027-01-01
  });

  it("returns the previous year at offset -1", () => {
    const { from, to } = periodRange("year", -1, NOW, TBILISI);
    expect(from.toISOString()).toBe("2024-12-31T20:00:00.000Z"); // 2025-01-01
    expect(to.toISOString()).toBe("2025-12-31T20:00:00.000Z"); // 2026-01-01
  });

  it("a user's timezone changes which calendar month 'now' falls into", () => {
    // 2026-03-01T02:00:00Z is already March in Tbilisi (+4) but still February in
    // New York (-5, before the March DST change) — the same instant, two different
    // "current months" depending on whose settings are used.
    const instant = new Date("2026-03-01T02:00:00Z");
    const tbilisiMonth = periodRange("month", 0, instant, "Asia/Tbilisi");
    const nyMonth = periodRange("month", 0, instant, "America/New_York");
    expect(tbilisiMonth.from.toISOString()).toBe("2026-02-28T20:00:00.000Z"); // March 1 in Tbilisi
    expect(nyMonth.from.toISOString()).toBe("2026-02-01T05:00:00.000Z"); // Feb 1 in New York
  });
});

// Budgets are keyed by the start of the user's month, so this must not depend on where the server is.
describe("budget months on a server outside the user's timezone", () => {
  const serverTimeZone = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "UTC";
    expect(new Date(2026, 11, 1).getTimezoneOffset()).toBe(0);
  });
  afterAll(() => {
    if (serverTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = serverTimeZone;
  });

  const DECEMBER_3 = new Date("2026-12-03T08:00:00Z");
  const monthStarts = (unit: "month" | "year", timeZone: string) => {
    const { from, to } = periodRange(unit, 0, DECEMBER_3, timeZone);
    return monthsInRange(from, to, timeZone).map((m) => m.from.toISOString());
  };

  it("reads the current month under the same start a limit was saved with", () => {
    expect(monthStarts("month", TBILISI)).toEqual(["2026-11-30T20:00:00.000Z"]);
  });

  it("splits a quarter into the user's months, each ending where the next starts", () => {
    const { from, to } = periodRange("quarter", 0, DECEMBER_3, TBILISI);
    const months = monthsInRange(from, to, TBILISI).map((m) => [m.from.toISOString(), m.to.toISOString()]);
    expect(months).toEqual([
      ["2026-09-30T20:00:00.000Z", "2026-10-31T20:00:00.000Z"],
      ["2026-10-31T20:00:00.000Z", "2026-11-30T20:00:00.000Z"],
      ["2026-11-30T20:00:00.000Z", "2026-12-31T20:00:00.000Z"],
    ]);
  });

  it("covers all twelve months of a year in a timezone with DST", () => {
    const starts = monthStarts("year", "Europe/Berlin");
    expect(starts).toHaveLength(12);
    expect(starts[2]).toBe("2026-02-28T23:00:00.000Z"); // 1 March, winter time
    expect(starts[3]).toBe("2026-03-31T22:00:00.000Z"); // 1 April, summer time
  });

  it("works for a user west of the server", () => {
    expect(monthStarts("month", "America/New_York")).toEqual(["2026-12-01T05:00:00.000Z"]);
  });

  it("finds the previous month's start for rollover, across a year boundary too", () => {
    const december = new Date("2026-11-30T20:00:00Z");
    expect(previousMonthStart(december, TBILISI).toISOString()).toBe("2026-10-31T20:00:00.000Z");
    const january = new Date("2025-12-31T20:00:00Z");
    expect(previousMonthStart(january, TBILISI).toISOString()).toBe("2025-11-30T20:00:00.000Z");
  });
});

describe("previousPeriodRange", () => {
  it("is the same as periodRange one offset earlier", () => {
    expect(previousPeriodRange("month", 0, NOW, TBILISI)).toEqual(periodRange("month", -1, NOW, TBILISI));
    expect(previousPeriodRange("quarter", -1, NOW, TBILISI)).toEqual(
      periodRange("quarter", -2, NOW, TBILISI),
    );
  });
});
