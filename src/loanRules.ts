// Pure rules and texts for money lent to others (MKB-071): due dates, reminder timing. No DB, no I/O.

import { escapeHtml, formatMoney } from "./format";
import { dueDayInMonth } from "./paymentDueCheck";

/** The reminder goes out at or after this hour on the user's clock, not at midnight. */
export const LOAN_REMIND_HOUR = 10;
export const LOAN_SNOOZE_DAYS = 3;
const MAX_YEARS_AHEAD = 10;

const pad = (n: number): string => String(n).padStart(2, "0");
const toIso = (year: number, month: number, day: number): string => `${year}-${pad(month)}-${pad(day)}`;

/** "2026-12-25" → "25.12.2026". */
export function formatDay(iso: string): string {
  return iso.split("-").reverse().join(".");
}

export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Same day next month, or that month's last day when it is shorter. */
export function addMonthIso(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const year = m === 12 ? y + 1 : y;
  const month = m === 12 ? 1 : m + 1;
  return toIso(year, month, dueDayInMonth(d, year, month));
}

/** A real calendar date, not in the past and not absurdly far ahead. */
export function isDueDate(iso: string, todayIso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d !== dueDayInMonth(d, y, m)) return false;
  return iso >= todayIso && y <= Number(todayIso.slice(0, 4)) + MAX_YEARS_AHEAD;
}

/** "25.12" or "25.12.2026"; without a year it is the nearest such day from today on. */
export function parseDueDate(text: string, todayIso: string): string | null {
  const match = /^(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?$/.exec(text.trim());
  if (!match) return null;
  const [day, month] = [Number(match[1]), Number(match[2])];
  const thisYear = Number(todayIso.slice(0, 4));
  let year = match[3] ? Number(match[3]) : thisYear;
  if (!match[3] && toIso(year, month, day) < todayIso) year += 1;
  const iso = toIso(year, month, day);
  return isDueDate(iso, todayIso) ? iso : null;
}

/** `>=` on the date, so a reminder missed while the bot was down still goes out. */
export function isLoanReminderDue(remindOn: string | null, todayIso: string, localHour: number): boolean {
  return remindOn !== null && remindOn <= todayIso && localHour >= LOAN_REMIND_HOUR;
}

export interface LoanLike {
  borrower: string;
  amount: number;
  currency: string;
  note: string | null;
  dueDate: string;
}

export function formatLoanReminder(loan: LoanLike, todayIso: string): string {
  const who = escapeHtml(loan.borrower);
  const sum = formatMoney(loan.amount, loan.currency);
  const head =
    loan.dueDate === todayIso
      ? `🤝 Сегодня ${who} должен вернуть вам ${sum}.`
      : `🤝 Напоминаю: ${who} должен вам ${sum}, срок был ${formatDay(loan.dueDate)}.`;
  return loan.note ? `${head}\nЗа что: ${escapeHtml(loan.note)}` : head;
}

export function formatLoanLine(loan: LoanLike, todayIso: string): string {
  const note = loan.note ? ` · ${escapeHtml(loan.note)}` : "";
  const overdue = loan.dueDate < todayIso ? " ⏰ просрочено" : "";
  return `${escapeHtml(loan.borrower)} — ${formatMoney(loan.amount, loan.currency)} до ${formatDay(loan.dueDate)}${note}${overdue}`;
}
