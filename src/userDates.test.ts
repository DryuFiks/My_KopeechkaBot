// Individual timestamps and due dates must read as the user sees them, whatever the server's clock is.

import { afterEach, describe, expect, it } from "vitest";
import type { Transaction } from "./db";
import { mainMoney } from "./displayMoney";
import { formatDateShort, formatGoalProgress, formatIsoWithOffset } from "./format";
import { formatTx } from "./txView";

const TBILISI = "Asia/Tbilisi";
// 3 December 01:00 in Tbilisi, still 2 December in UTC.
const NIGHT = new Date("2026-12-02T21:00:00Z");

const originalTz = process.env.TZ;
function serverIn(timeZone: string): void {
  process.env.TZ = timeZone;
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
}
afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("operation timestamps", () => {
  it("shows the user's wall clock, not UTC or the server's", () => {
    serverIn("America/New_York");
    expect(formatDateShort(NIGHT, TBILISI)).toBe("2026-12-03 01:00");
  });

  it("follows daylight saving time of the user's zone", () => {
    serverIn("UTC");
    expect(formatDateShort(new Date("2026-07-01T12:00:00Z"), "Europe/Berlin")).toBe("2026-07-01 14:00");
    expect(formatDateShort(new Date("2026-01-01T12:00:00Z"), "Europe/Berlin")).toBe("2026-01-01 13:00");
  });

  it("dates an operation line in the user's zone", () => {
    serverIn("UTC");
    const tx: Transaction = {
      id: 1,
      user_id: "1",
      type: "expense",
      amount: "20",
      currency: "GEL",
      amount_gel: "20",
      category: null,
      note: null,
      created_at: NIGHT,
    };
    expect(formatTx(tx, mainMoney("GEL", 1), TBILISI)).toBe("2026-12-03 01:00  -20.00 GEL");
  });
});

describe("export timestamps", () => {
  it("writes local time with its offset, so the instant stays unambiguous", () => {
    serverIn("UTC");
    expect(formatIsoWithOffset(NIGHT, TBILISI)).toBe("2026-12-03T01:00:00+04:00");
    expect(formatIsoWithOffset(NIGHT, "America/New_York")).toBe("2026-12-02T16:00:00-05:00");
    expect(formatIsoWithOffset(NIGHT, "Asia/Kolkata")).toBe("2026-12-03T02:30:00+05:30");
    expect(formatIsoWithOffset(NIGHT, "UTC")).toBe("2026-12-02T21:00:00+00:00");
  });

  it("keeps the same instant when read back, to the second", () => {
    serverIn("UTC");
    const withMillis = new Date("2026-12-02T21:00:07.900Z");
    const text = formatIsoWithOffset(withMillis, TBILISI);
    expect(new Date(text).toISOString()).toBe("2026-12-02T21:00:07.000Z");
  });
});

describe("goal due date", () => {
  /** What pg returns for a DATE column: midnight on the server's clock. Call after serverIn(). */
  const dueDate = (day: number) => new Date(2026, 11, day);
  const goal = (targetDate: Date) => ({ title: "Отпуск", savedGel: 100, targetGel: 1000, targetDate });

  it("is overdue once the user's calendar has moved past it, even if UTC has not", () => {
    serverIn("UTC");
    expect(formatGoalProgress(goal(dueDate(2)), TBILISI, NIGHT)).toContain(
      "просрочено (срок был 02.12.2026)",
    );
  });

  it("is not overdue on the due day itself when the server is east of UTC", () => {
    serverIn("Europe/Moscow");
    const noon = new Date("2026-12-03T08:00:00Z");
    expect(formatGoalProgress(goal(dueDate(3)), TBILISI, noon)).toContain("· срок: 03.12.2026");
  });

  it("is not overdue while it is still the due day for a user west of UTC", () => {
    serverIn("Asia/Tbilisi");
    const evening = new Date("2026-12-03T02:00:00Z"); // 2 December 21:00 in New York
    expect(formatGoalProgress(goal(dueDate(2)), "America/New_York", evening)).toContain("· срок: 02.12.2026");
  });
});
