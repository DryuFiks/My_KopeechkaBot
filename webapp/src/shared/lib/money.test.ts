import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatMain,
  formatMoney,
  fromGel,
  mainCurrency,
  percent,
  setMainMoney,
  subscribeMainMoney,
  toGel,
} from "./money";

const NBSP = "\u00a0";
/** ru-RU group separators are no-break spaces; compare on plain ones. */
const plain = (s: string) => s.replace(/\s/g, " ");

afterEach(() => setMainMoney("GEL", 1));

describe("percent", () => {
  it("rounds and caps at 100", () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(500, 100)).toBe(100);
  });
  it("is 0 for a non-positive total", () => {
    expect(percent(5, 0)).toBe(0);
    expect(percent(5, -1)).toBe(0);
  });
});

describe("formatting", () => {
  it("shows two decimals and the currency sign, kept on one line", () => {
    expect(formatMain(200.93)).toBe(`200,93${NBSP}₾`);
    expect(formatMoney(5, "RUB")).toBe(`5,00${NBSP}₽`);
    expect(formatMoney(5, "KZT")).toContain("₸");
    expect(formatMoney(5, "TRY")).toContain("₺");
    expect(formatMoney(5, "USD")).toContain("$");
  });
});

describe("main currency", () => {
  it("converts stored GEL for display and typed amounts back to GEL", () => {
    setMainMoney("KZT", 0.0051174);
    expect(plain(formatMain(511.74))).toBe("100 000,00 ₸");
    expect(fromGel(toGel(100000))).toBe(100000);
  });

  it("stays in GEL while the rate is unknown", () => {
    setMainMoney("TRY", null);
    expect(mainCurrency()).toBe("GEL");
    expect(formatMain(10)).toContain("₾");
  });

  it("notifies subscribers only when something changed", () => {
    const notify = vi.fn();
    const stop = subscribeMainMoney(notify);
    setMainMoney("TRY", 0.0458);
    setMainMoney("TRY", 0.0458);
    stop();
    setMainMoney("GEL", 1);
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
