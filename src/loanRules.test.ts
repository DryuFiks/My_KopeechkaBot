import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  addMonthIso,
  formatLoanLine,
  formatLoanReminder,
  isDueDate,
  isLoanReminderDue,
  parseDueDate,
} from "./loanRules";

const TODAY = "2026-12-13";

describe("parseDueDate", () => {
  it("reads a full date and a day.month without a year", () => {
    expect(parseDueDate("25.12.2027", TODAY)).toBe("2027-12-25");
    expect(parseDueDate("25.12", TODAY)).toBe("2026-12-25");
    expect(parseDueDate("13/12", TODAY)).toBe(TODAY);
  });

  it("moves a day.month that has already passed to next year", () => {
    expect(parseDueDate("5.01", TODAY)).toBe("2027-01-05");
  });

  it("rejects impossible, past, far-off and unreadable dates", () => {
    for (const text of ["31.02", "01.01.2026", "01.01.2099", "5.13", "завтра", "25"]) {
      expect(parseDueDate(text, TODAY)).toBeNull();
    }
  });
});

describe("date helpers", () => {
  it("adds days across a year and a month without overflowing", () => {
    expect(addDaysIso("2026-12-30", 3)).toBe("2027-01-02");
    expect(addMonthIso("2027-01-31")).toBe("2027-02-28");
    expect(addMonthIso("2026-12-13")).toBe("2027-01-13");
  });

  it("accepts only real dates from today on", () => {
    expect(isDueDate(TODAY, TODAY)).toBe(true);
    expect(isDueDate("2026-12-12", TODAY)).toBe(false);
    expect(isDueDate("2027-02-30", TODAY)).toBe(false);
    expect(isDueDate("", TODAY)).toBe(false);
  });
});

describe("isLoanReminderDue", () => {
  it("waits for the date and for 10:00 on the user's clock", () => {
    expect(isLoanReminderDue("2026-12-14", TODAY, 12)).toBe(false);
    expect(isLoanReminderDue(TODAY, TODAY, 9)).toBe(false);
    expect(isLoanReminderDue(TODAY, TODAY, 10)).toBe(true);
  });

  it("still fires for a day the bot missed, and never once sent or muted", () => {
    expect(isLoanReminderDue("2026-12-10", TODAY, 10)).toBe(true);
    expect(isLoanReminderDue(null, TODAY, 10)).toBe(false);
  });
});

describe("texts", () => {
  const loan = { borrower: "Вася", amount: 200, currency: "KZT", note: "ужин <3", dueDate: TODAY };

  it("says who, how much and what for, with HTML escaped", () => {
    expect(formatLoanReminder(loan, TODAY)).toBe(
      "🤝 Сегодня Вася должен вернуть вам 200.00 KZT.\nЗа что: ужин &lt;3",
    );
  });

  it("mentions the original date once it has passed", () => {
    const late = { ...loan, note: null, dueDate: "2026-12-10" };
    expect(formatLoanReminder(late, TODAY)).toBe(
      "🤝 Напоминаю: Вася должен вам 200.00 KZT, срок был 10.12.2026.",
    );
    expect(formatLoanLine(late, TODAY)).toBe("Вася — 200.00 KZT до 10.12.2026 ⏰ просрочено");
  });
});
