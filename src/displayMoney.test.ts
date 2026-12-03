import { describe, expect, it } from "vitest";
import { CURRENCY_LIST, effectiveRateToGel } from "./currencies";
import { mainMoney, rateWarning } from "./displayMoney";
import { formatRate } from "./format";
import { isParseError, parseAmountLine, parseTransactionMessage } from "./parser";
import { formatTx } from "./txView";
import type { Transaction } from "./db";

// NBG, 2026-12-03: 100 KZT = 0.5686 GEL, 1 TRY = 0.0509 GEL.
const KZT = effectiveRateToGel(0.005686, "KZT", 0.9);
const TRY = effectiveRateToGel(0.0509, "TRY", 0.9);

describe("main currency", () => {
  it("shows stored GEL in the main currency", () => {
    expect(mainMoney("KZT", 0.005686).format(56.86)).toBe("10000.00 KZT");
    expect(mainMoney("TRY", 0.0509).format(50.9)).toBe("1000.00 TRY");
    expect(mainMoney("GEL", 1).format(12.5)).toBe("12.50 GEL");
  });

  it.each([
    ["KZT", KZT],
    ["TRY", TRY],
  ] as const)("an amount typed in %s comes back unchanged at the same rate", (currency, rate) => {
    const money = mainMoney(currency, rate);
    for (const amount of [1, 999.99, 5000, 100000, 12345678]) {
      expect(money.fromGel(money.toGel(amount))).toBeCloseTo(amount, 1);
    }
  });

  it("falls back to GEL with a note when the rate is unknown, never guessing", () => {
    const money = mainMoney("KZT", null);
    expect(money.ok).toBe(false);
    expect(money.format(10)).toBe("10.00 GEL");
    expect(rateWarning(money)).toContain("KZT");
    expect(rateWarning(mainMoney("GEL", 1))).toBeNull();
  });

  it("quotes cheap currencies per 100 units", () => {
    expect(formatRate("KZT", 0.005686)).toBe("100 KZT → 0.5686 GEL");
    expect(formatRate("USD", 2.7)).toBe("USD → 2.7000 GEL");
  });
});

describe("parser with a main currency", () => {
  it("accepts tenge and lira codes", () => {
    expect(parseTransactionMessage("-5000 kzt еда")).toMatchObject({ currency: "KZT", category: "еда" });
    expect(parseTransactionMessage("-100 TRY taksi")).toMatchObject({ currency: "TRY" });
  });

  it("uses the main currency when the line names none, and an explicit code wins", () => {
    expect(parseTransactionMessage("-5000 еда", "KZT")).toMatchObject({ currency: "KZT" });
    expect(parseAmountLine("25 обед", "TRY")).toMatchObject({ currency: "TRY" });
    expect(parseTransactionMessage("-20 gel такси", "KZT")).toMatchObject({ currency: "GEL" });
  });

  it("lists every supported code in the unknown-currency error", () => {
    const result = parseTransactionMessage("-10 eur");
    expect(isParseError(result) && result.error).toContain(CURRENCY_LIST);
  });
});

describe("formatTx", () => {
  const tx = {
    type: "expense",
    amount: "5000.00",
    currency: "KZT",
    amount_gel: "25.5870",
    category: "еда",
    note: null,
    created_at: new Date("2026-12-03T10:00:00Z"),
  } as Transaction;

  it("adds the main-currency value only when the operation is in another currency", () => {
    expect(formatTx(tx, mainMoney("KZT", KZT), "Asia/Tbilisi")).not.toContain("≈");
    expect(formatTx(tx, mainMoney("GEL", 1), "Asia/Tbilisi")).toContain("≈ 25.59 GEL");
  });
});
