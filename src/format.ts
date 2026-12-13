// V4 — single formatting mode chosen: Telegram HTML parse_mode.
// Any user-supplied text (category, note) MUST go through escapeHtml before
// being embedded in a reply, so brackets/asterisks/underscores in notes
// never break the markup.

import { getZonedParts, zonedToday, zonedTodayIso } from "./timezone";

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export const PARSE_MODE = "HTML" as const;

/** Unified money format used across every screen: two decimals, currency after the number. */
export function formatMoney(amount: number | string, currency: string): string {
  const value = typeof amount === "string" ? parseFloat(amount) : amount;
  return `${value.toFixed(2)} ${currency}`;
}

/** Same as formatMoney, with an explicit +/- sign so income/expense are never ambiguous. */
export function formatSignedAmount(
  type: "expense" | "income",
  amount: number | string,
  currency: string,
): string {
  const sign = type === "expense" ? "-" : "+";
  return `${sign}${formatMoney(amount, currency)}`;
}

/** Renders a stored GEL amount; screens pass the user's main currency (displayMoney.ts). */
export type GelFormatter = (amountGel: number) => string;
export const inGel: GelFormatter = (amountGel) => formatMoney(amountGel, "GEL");

/** MKB-070: the month's bottom line (income minus expense), spelled out so the sign can't be missed. */
export function formatMonthResult(
  incomeGel: number,
  expenseGel: number,
  money: GelFormatter = inGel,
): string[] {
  const net = Math.round((incomeGel - expenseGel) * 100) / 100;
  const result =
    net > 0
      ? `+${money(net)} (в плюсе)`
      : net < 0
        ? `${money(net)} (потрачено больше, чем получено)`
        : money(0);
  return [`Доход: ${money(incomeGel)}`, `Расход: ${money(expenseGel)}`, `Итог месяца: ${result}`];
}

/** One NBG rate line; cheap currencies are quoted per 100 units so the digits don't vanish. */
export function formatRate(currency: string, rateToGel: number): string {
  const units = rateToGel < 0.1 ? 100 : 1;
  return `${units === 1 ? "" : `${units} `}${currency} → ${(rateToGel * units).toFixed(4)} GEL`;
}

const pad2 = (value: number): string => String(value).padStart(2, "0");

function isoDay({ year, month, day }: { year: number; month: number; day: number }): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** "2026-03-05 14:30" on the user's clock — the one date/time format used across screens. */
export function formatDateShort(date: Date, timeZone: string): string {
  const parts = getZonedParts(date, timeZone);
  return `${isoDay(parts)} ${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/** "2026-03-05T14:30:07+04:00" for exports: the user's clock, with the offset keeping the instant exact. */
export function formatIsoWithOffset(date: Date, timeZone: string): string {
  const p = getZonedParts(date, timeZone);
  const wallClockAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const offset = Math.round((wallClockAsUtc - date.getTime()) / 60_000);
  const abs = Math.abs(offset);
  const suffix = `${offset < 0 ? "-" : "+"}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
  return `${isoDay(p)}T${pad2(p.hour)}:${pad2(p.minute)}:${pad2(p.second)}${suffix}`;
}

/** A change in currency, always signed: "+50.00 GEL", "-20.00 GEL", "0.00 GEL". */
export function formatDelta(diff: number, currency: string): string {
  const sign = diff > 0 ? "+" : "";
  return `${sign}${formatMoney(diff, currency)}`;
}

/**
 * A period-over-period percent change. Never divides by a zero (or negative-then-positive
 * sign flip) previous value — those cases have no meaningful percent, so this returns
 * "н/д" (not applicable) instead of Infinity/NaN or a made-up number.
 */
export function formatPercentDelta(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? "0%" : "н/д";
  const percent = Math.round(((current - previous) / Math.abs(previous)) * 100);
  const sign = percent > 0 ? "+" : "";
  return `${sign}${percent}%`;
}

const RU_MONTHS_GENITIVE = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

const RU_MONTHS_NOMINATIVE = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];

/** `month` is 1–12, as zonedToday returns it. */
function formatCalendarDate({ year, month, day }: { year: number; month: number; day: number }): string {
  return `${pad2(day)}.${pad2(month)}.${year}`;
}

/** For a DATE column, which pg returns as server-local midnight: its local parts are the stored date. */
function dateColumnParts(date: Date): { year: number; month: number; day: number } {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() };
}

/**
 * A human label for a [from, to) range: a single day, a whole calendar month,
 * or a generic inclusive date range — so every report says what period it covers.
 * The bounds are instants, so the dates shown are the ones the user sees in `timeZone`.
 */
export function formatPeriodLabel(from: Date, to: Date, timeZone: string): string {
  const first = zonedToday(timeZone, from);
  // `to` is exclusive: the instant right before it falls on the last day of the range.
  const last = zonedToday(timeZone, new Date(to.getTime() - 1));
  const sameMonth = first.year === last.year && first.month === last.month;
  if (sameMonth && first.day === last.day) {
    return `${first.day} ${RU_MONTHS_GENITIVE[first.month - 1]} ${first.year}`;
  }
  if (sameMonth && first.day === 1 && zonedToday(timeZone, to).day === 1) {
    return `${RU_MONTHS_NOMINATIVE[first.month - 1]} ${first.year}`;
  }
  return `${formatCalendarDate(first)} – ${formatCalendarDate(last)}`;
}

/** Title + lines, or a helpful empty-state instead of a bare "no data". */
export function renderScreen(params: { title: string; lines: string[]; emptyText?: string }): string {
  const { title, lines, emptyText } = params;
  const body = lines.length > 0 ? lines.join("\n") : (emptyText ?? "Пока нет данных.");
  return `<b>${escapeHtml(title)}</b>\n${body}`;
}

export interface BalanceOverviewLike {
  totalGel: number;
  unconvertedByCurrency: { currency: string; amount: number }[];
}

/**
 * The balance shown after saving a transaction. Never invents a number: when some of the
 * user's transactions couldn't be converted to GEL, the GEL total is labelled as excluding
 * them, and their raw per-currency sums are listed separately instead of being folded in.
 */
export function formatBalanceOverview(overview: BalanceOverviewLike, money: GelFormatter = inGel): string {
  const hasUnconverted = overview.unconvertedByCurrency.length > 0;
  const lines = [
    hasUnconverted
      ? `Остаток (без валют без курса): ${money(overview.totalGel)}`
      : `Остаток: ${money(overview.totalGel)}`,
  ];
  for (const entry of overview.unconvertedByCurrency) {
    lines.push(`⚠️ Также есть операции без курса: ${formatMoney(entry.amount, entry.currency)}`);
  }
  return lines.join("\n");
}

export interface BudgetCategoryLike {
  category: string | null;
  limitGel: number | null;
  effectiveLimitGel: number | null;
  spentGel: number;
  rollover: boolean;
}

/**
 * One category's plan-vs-fact line. Never divides by a zero plan: a zero (or absent)
 * limit gets a description instead of a percentage. Deviation is shown in both currency
 * and percent, and stays neutral ("+50.00 GEL, +10%") rather than judgmental wording.
 */
export function formatBudgetCategoryLine(row: BudgetCategoryLike, money: GelFormatter = inGel): string {
  const name = row.category ? escapeHtml(row.category) : "Без категории";
  const spentText = money(row.spentGel);

  if (row.effectiveLimitGel === null) {
    return `${name}: ${spentText} (без лимита)`;
  }

  const limit = row.effectiveLimitGel;
  const rolloverNote =
    row.rollover && row.limitGel !== null && limit !== row.limitGel
      ? ` [план ${money(row.limitGel)} + перенос ${money(limit - row.limitGel)}]`
      : "";

  if (limit === 0) {
    return row.spentGel === 0
      ? `${name}: ${spentText} / ${money(0)}`
      : `${name}: ${spentText} при плане ${money(0)}${rolloverNote}`;
  }

  const diff = row.spentGel - limit;
  const sign = diff > 0 ? "+" : "";
  const percent = Math.round((diff / limit) * 100);
  return `${name}: ${spentText} / ${money(limit)}${rolloverNote} (${sign}${money(diff)}, ${sign}${percent}%)`;
}

export interface GoalProgressLike {
  title: string;
  savedGel: number;
  targetGel: number;
  targetDate: Date | null;
}

/**
 * One savings goal's progress line. The percent is capped at 100% for display even if
 * contributions exceed the target — the underlying saved amount itself is never capped,
 * only how the ratio is shown. "Overdue" compares calendar dates only (not time-of-day),
 * since target_date is a date, not an instant: the stored day against today in `timeZone`.
 */
export function formatGoalProgress(
  goal: GoalProgressLike,
  timeZone: string,
  today = new Date(),
  money: GelFormatter = inGel,
): string {
  const percent = goal.targetGel > 0 ? Math.min(100, Math.round((goal.savedGel / goal.targetGel) * 100)) : 0;
  const base = `${escapeHtml(goal.title)}: ${money(goal.savedGel)} / ${money(goal.targetGel)} (${percent}%)`;

  if (goal.targetGel > 0 && goal.savedGel >= goal.targetGel) {
    return `${base} 🎉 цель достигнута`;
  }
  if (goal.targetDate) {
    const due = dateColumnParts(goal.targetDate);
    if (isoDay(due) < zonedTodayIso(timeZone, today)) {
      return `${base} ⏰ просрочено (срок был ${formatCalendarDate(due)})`;
    }
    return `${base} · срок: ${formatCalendarDate(due)}`;
  }
  return base;
}

export interface Page<T> {
  items: T[];
  page: number;
  totalPages: number;
}

/** Clamps `page` into range and slices `items` into a page of `pageSize` — for long lists. */
export function paginate<T>(items: T[], page: number, pageSize: number): Page<T> {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const clampedPage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = clampedPage * pageSize;
  return { items: items.slice(start, start + pageSize), page: clampedPage, totalPages };
}
