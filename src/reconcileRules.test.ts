import { describe, expect, it } from "vitest";
import {
  buildAdjustment,
  computeDifference,
  defaultCategory,
  formatReconcileResult,
  parseActualBalance,
} from "./reconcileRules";

const gel = { currency: "GEL" as const, fromGel: (g: number) => Math.round(g * 100) / 100 };
const fmt = (g: number) => `${g.toFixed(2)} GEL`;

describe("computeDifference", () => {
  it("matches within a cent", () => {
    expect(computeDifference(100, 100.004)).toMatchObject({ matches: true, kind: null });
  });
  it("bot has more than reality → expense", () => {
    expect(computeDifference(100, 92.5)).toEqual({ differenceGel: -7.5, matches: false, kind: "expense" });
  });
  it("reality has more → income", () => {
    expect(computeDifference(100, 110)).toMatchObject({ differenceGel: 10, kind: "income" });
  });
  it("works with a negative bot balance", () => {
    expect(computeDifference(-50, 0)).toMatchObject({ differenceGel: 50, kind: "income" });
  });
});

describe("buildAdjustment", () => {
  it("is null when everything matches", () => {
    expect(buildAdjustment(computeDifference(5, 5), gel)).toBeNull();
  });
  it("uses the main currency", () => {
    const usd = { currency: "USD" as const, fromGel: (g: number) => Math.round((g / 2.7) * 100) / 100 };
    expect(buildAdjustment(computeDifference(100, 73), usd)).toEqual({
      type: "expense",
      amount: 10,
      currency: "USD",
      amountGel: 27,
    });
  });
  it("falls back to GEL when the amount rounds to zero in the main currency", () => {
    const usd = { currency: "USD" as const, fromGel: (g: number) => Math.round((g / 2.7) * 100) / 100 };
    expect(buildAdjustment(computeDifference(10, 10.01), usd)).toMatchObject({
      currency: "GEL",
      amount: 0.01,
    });
  });
});

describe("formatReconcileResult", () => {
  it("says it matches", () => {
    const diff = computeDifference(10, 10);
    expect(formatReconcileResult({ calculatedGel: 10, actualGel: 10, diff, category: null }, fmt)).toContain(
      "Всё сходится",
    );
  });
  it("shows the signed difference and default category", () => {
    const diff = computeDifference(100, 92.5);
    const text = formatReconcileResult({ calculatedGel: 100, actualGel: 92.5, diff, category: null }, fmt);
    expect(text).toContain("Разница: −7.50 GEL");
    expect(text).toContain(`категория: ${defaultCategory("expense")}`);
  });
  it("warns that income lands in the month's income", () => {
    const diff = computeDifference(100, 110);
    expect(
      formatReconcileResult({ calculatedGel: 100, actualGel: 110, diff, category: "Подарки" }, fmt),
    ).toContain("доходы месяца");
  });
});

describe("parseActualBalance", () => {
  it("reads numbers, zero, negatives and a comma", () => {
    expect(parseActualBalance("1 250,5")).toBe(1250.5);
    expect(parseActualBalance("0")).toBe(0);
    expect(parseActualBalance("-40")).toBe(-40);
  });
  it("rejects text and huge values", () => {
    expect(parseActualBalance("много")).toHaveProperty("error");
    expect(parseActualBalance("99999999999")).toHaveProperty("error");
  });
});
