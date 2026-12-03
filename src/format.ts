// V4 — single formatting mode chosen: Telegram HTML parse_mode.
// Any user-supplied text (category, note) MUST go through escapeHtml before
// being embedded in a reply, so brackets/asterisks/underscores in notes
// never break the markup.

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

/** One NBG rate line; cheap currencies are quoted per 100 units so the digits don't vanish. */
export function formatRate(currency: string, rateToGel: number): string {
  const units = rateToGel < 0.1 ? 100 : 1;
  return `${units === 1 ? "" : `${units} `}${currency} → ${(rateToGel * units).toFixed(4)} GEL`;
}

/** "2026-03-05 14:30" — the one date/time format used across screens and exports. */
export function formatDateShort(date: Date): string {
  return date.toISOString().slice(0, 16).replace("T", " ");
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

const DAY_MS = 24 * 60 * 60 * 1000;

function isNextCalendarMonth(from: Date, to: Date): boolean {
  const sameYearNextMonth = to.getFullYear() === from.getFullYear() && to.getMonth() === from.getMonth() + 1;
  const yearRollover =
    from.getMonth() === 11 && to.getMonth() === 0 && to.getFullYear() === from.getFullYear() + 1;
  return sameYearNextMonth || yearRollover;
}

function formatShortDate(date: Date): string {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${day}.${month}.${date.getFullYear()}`;
}

/**
 * A human label for a [from, to) range: a single day, a whole calendar month,
 * or a generic inclusive date range — so every report says what period it covers.
 */
export function formatPeriodLabel(from: Date, to: Date): string {
  if (to.getTime() - from.getTime() === DAY_MS) {
    return `${from.getDate()} ${RU_MONTHS_GENITIVE[from.getMonth()]} ${from.getFullYear()}`;
  }
  const isFullMonth = from.getDate() === 1 && to.getDate() === 1 && isNextCalendarMonth(from, to);
  if (isFullMonth) {
    return `${RU_MONTHS_NOMINATIVE[from.getMonth()]} ${from.getFullYear()}`;
  }
  const inclusiveTo = new Date(to.getTime() - DAY_MS);
  return `${formatShortDate(from)} – ${formatShortDate(inclusiveTo)}`;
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

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * One savings goal's progress line. The percent is capped at 100% for display even if
 * contributions exceed the target — the underlying saved amount itself is never capped,
 * only how the ratio is shown. "Overdue" compares calendar dates only (not time-of-day),
 * since target_date is a date, not an instant.
 */
export function formatGoalProgress(
  goal: GoalProgressLike,
  today = new Date(),
  money: GelFormatter = inGel,
): string {
  const percent = goal.targetGel > 0 ? Math.min(100, Math.round((goal.savedGel / goal.targetGel) * 100)) : 0;
  const base = `${escapeHtml(goal.title)}: ${money(goal.savedGel)} / ${money(goal.targetGel)} (${percent}%)`;

  if (goal.targetGel > 0 && goal.savedGel >= goal.targetGel) {
    return `${base} 🎉 цель достигнута`;
  }
  if (goal.targetDate) {
    if (isoDate(goal.targetDate) < isoDate(today)) {
      return `${base} ⏰ просрочено (срок был ${formatShortDate(goal.targetDate)})`;
    }
    return `${base} · срок: ${formatShortDate(goal.targetDate)}`;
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
