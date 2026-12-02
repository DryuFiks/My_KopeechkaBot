import { describe, expect, it } from "vitest";
import { poolErrorLevel } from "./poolErrorLevel";

describe("poolErrorLevel", () => {
  it("treats a Postgres shutdown (57P01) as a warning", () => {
    const err = Object.assign(new Error("terminating connection due to administrator command"), {
      code: "57P01",
    });
    expect(poolErrorLevel(err)).toBe("warn");
  });

  it("keeps other Postgres codes as errors", () => {
    // 57P02 — crash_shutdown: unlike a planned restart, this one needs attention.
    const err = Object.assign(new Error("terminating connection because of crash"), { code: "57P02" });
    expect(poolErrorLevel(err)).toBe("error");
  });

  it("keeps errors without a code as errors", () => {
    expect(poolErrorLevel(new Error("Connection terminated unexpectedly"))).toBe("error");
  });
});
