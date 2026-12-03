import { beforeEach, describe, expect, it, vi } from "vitest";
import { zonedMonthBoundaries } from "../timezone";
import { getBudgetReport } from "./budget";

const query = vi.hoisted(() => vi.fn());
vi.mock("../db", () => ({ pool: { query } }));

const NOW = new Date("2026-12-15T12:00:00Z");

describe("getBudgetReport month keys", () => {
  beforeEach(() => {
    query.mockReset();
    query.mockResolvedValue({ rows: [] });
  });

  it.each(["Asia/Tbilisi", "America/New_York", "UTC"])(
    "looks up December limits as 2026-12-01 and counts spending from local midnight (%s)",
    async (timeZone) => {
      const { from, to } = zonedMonthBoundaries(NOW, timeZone);

      await getBudgetReport(1, from, to, timeZone);

      expect(query.mock.calls[0][1]).toEqual([1, "2026-12-01", from, to]);
    },
  );

  it("looks up the rolled-over limits as 2026-11-01", async () => {
    query.mockResolvedValueOnce({
      rows: [{ category: "Еда", limit_gel: "500", rollover: true, spent: "0", kind: "variable" }],
    });
    const { from, to } = zonedMonthBoundaries(NOW, "Asia/Tbilisi");

    await getBudgetReport(1, from, to, "Asia/Tbilisi");

    const prevFrom = zonedMonthBoundaries(new Date("2026-11-15T12:00:00Z"), "Asia/Tbilisi").from;
    expect(query.mock.calls[1][1]).toEqual([1, "2026-11-01", prevFrom, from]);
  });
});
