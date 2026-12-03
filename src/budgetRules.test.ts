import { describe, expect, it } from "vitest";
import { projectMonthSpending, sumBudgetRemaining, suggestBudgetSplit } from "./budgetRules";

/** A category row as getBudgetReport returns it; `carried` is the leftover rolled into this month. */
function row(limitGel: number | null, spentGel: number, carried = 0) {
  return { limitGel, spentGel, effectiveLimitGel: limitGel === null ? null : limitGel + carried };
}

describe("sumBudgetRemaining", () => {
  it("counts a leftover rolled over inside the range only once", () => {
    expect(sumBudgetRemaining([[row(300, 0)], [row(500, 100, 300)]])).toBe(700);
  });

  it("keeps the leftover rolled in from the month before the range", () => {
    expect(sumBudgetRemaining([[row(500, 100, 300)]])).toBe(700);
    expect(sumBudgetRemaining([[row(500, 100, 300)], [row(200, 0, 400)]])).toBe(900);
  });

  it("counts every month once when the rollover runs through the whole quarter", () => {
    expect(sumBudgetRemaining([[row(300, 0)], [row(300, 0, 300)], [row(300, 0, 300)]])).toBe(900);
  });

  it("still lets an overspent month reduce the total", () => {
    expect(sumBudgetRemaining([[row(300, 400)], [row(500, 100)]])).toBe(300);
  });

  it("returns null without any limit, but a real 0 when the budget is fully spent", () => {
    expect(sumBudgetRemaining([[row(null, 50)], []])).toBeNull();
    expect(sumBudgetRemaining([[row(300, 300)]])).toBe(0);
  });
});

describe("suggestBudgetSplit", () => {
  it("splits income 50/30/20 between essentials, discretionary and savings", () => {
    expect(suggestBudgetSplit(1000)).toEqual({
      essentialsGel: 500,
      discretionaryGel: 300,
      savingsGel: 200,
    });
  });

  it("the three shares add up to the whole income", () => {
    const split = suggestBudgetSplit(1234.56);
    const total = split.essentialsGel + split.discretionaryGel + split.savingsGel;
    expect(total).toBeCloseTo(1234.56, 2);
  });

  it("returns zero for zero income instead of dividing by anything", () => {
    expect(suggestBudgetSplit(0)).toEqual({ essentialsGel: 0, discretionaryGel: 0, savingsGel: 0 });
  });
});

describe("projectMonthSpending", () => {
  it("extrapolates the daily pace to the whole month", () => {
    expect(projectMonthSpending(300, 10, 30)).toBe(900);
  });
  it("returns null before any day elapsed and clamps elapsed days to the month", () => {
    expect(projectMonthSpending(100, 0, 30)).toBeNull();
    expect(projectMonthSpending(300, 40, 30)).toBe(300);
  });
});
