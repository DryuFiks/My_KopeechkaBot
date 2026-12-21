import { describe, expect, it } from "vitest";
import { FEE_DEFAULT_NOTE, parseFee } from "./feeRules";

describe("parseFee", () => {
  it("reads amount, currency and the whole rest as a note", () => {
    expect(parseFee("3 gel перевод на tbc", "USD")).toEqual({
      amount: 3,
      currency: "GEL",
      note: "перевод на tbc",
    });
  });
  it("uses the main currency and a default note", () => {
    expect(parseFee("1,5", "KZT")).toEqual({ amount: 1.5, currency: "KZT", note: FEE_DEFAULT_NOTE });
  });
  it("explains the usage when empty and rejects bad input", () => {
    expect(parseFee("  ", "GEL")).toHaveProperty("error");
    expect(parseFee("abc", "GEL")).toHaveProperty("error");
    expect(parseFee("0", "GEL")).toHaveProperty("error");
  });
});
