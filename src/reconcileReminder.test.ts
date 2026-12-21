import { describe, expect, it } from "vitest";
import { isReconcileDue } from "./reconcileReminder";

const now = new Date("2026-12-02T08:00:00Z");
const base = {
  enabled: true,
  dayOfMonth: 2,
  localHour: 10,
  todayIso: "2026-12-02",
  lastSentIso: null,
  lastActiveAt: new Date("2026-12-01T10:00:00Z"),
  now,
};

describe("isReconcileDue", () => {
  it("is due in the first days of the month after 10:00", () => {
    expect(isReconcileDue(base)).toBe(true);
  });
  it("is off by default and when disabled", () => {
    expect(isReconcileDue({ ...base, enabled: false })).toBe(false);
  });
  it("waits for 10:00 and stops after the 3rd", () => {
    expect(isReconcileDue({ ...base, localHour: 9 })).toBe(false);
    expect(isReconcileDue({ ...base, dayOfMonth: 4 })).toBe(false);
  });
  it("sends once a month", () => {
    expect(isReconcileDue({ ...base, lastSentIso: "2026-12-01" })).toBe(false);
    expect(isReconcileDue({ ...base, lastSentIso: "2026-11-02" })).toBe(true);
  });
  it("skips users who have been away for two months", () => {
    expect(isReconcileDue({ ...base, lastActiveAt: new Date("2026-09-01T00:00:00Z") })).toBe(false);
    expect(isReconcileDue({ ...base, lastActiveAt: null })).toBe(false);
  });
});
