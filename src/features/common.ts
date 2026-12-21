import { Context } from "grammy";
import { getSummaryForRange } from "../db";
import { getBudgetReport } from "../db/budget";
import { getUserSettings } from "../db/settings";
import type { SupportedCurrency } from "../currencies";
import { moneyFor } from "../displayCurrency";
import { rateWarning } from "../displayMoney";
import { mainKeyboard } from "../keyboards";
import {
  formatBudgetCategoryLine,
  formatMonthResult,
  formatPeriodLabel,
  renderScreen,
  PARSE_MODE,
  type GelFormatter,
} from "../format";
import { renderBarRow } from "../charts";
import { zonedMonthBoundaries, zonedMonthKey } from "../timezone";
import { CATEGORY_KIND_LABEL, CATEGORY_KIND_ORDER } from "../budgetRules";
import type { BudgetCategoryReport } from "../db/budget";
import type { TransactionType } from "../parser";

export type Flow = {
  type: TransactionType;
  amount?: number;
  currency?: SupportedCurrency;
  category?: string | null;
  note?: string | null;
  stage: "currency" | "category" | "newCategory" | "amount" | "confirm" | "comment";
  /** Categories shown at the "category" stage, so cat:<index> callbacks can resolve them. */
  categoryOptions?: string[];
};

export const flows = new Map<number, Flow>();

/** MKB-071: the «дать в долг» wizard — its own shape, driven by the same single text handler. */
export type LoanFlow = {
  stage: "currency" | "amount" | "borrower" | "due" | "note" | "confirm";
  currency?: SupportedCurrency;
  amount?: number;
  borrower?: string;
  /** "YYYY-MM-DD" in the user's calendar. */
  dueDate?: string;
  note?: string | null;
};

export const loanFlows = new Map<number, LoanFlow>();

/** MKB-073: «сверка баланса» — реальный остаток -> разница -> корректировка. */
export type ReconcileFlow = {
  stage: "amount" | "confirm" | "category";
  calculatedGel?: number;
  actualGel?: number;
  category?: string | null;
  categoryOptions?: string[];
};

export const reconcileFlows = new Map<number, ReconcileFlow>();
const NO_LIMITS_HINT =
  "На этот месяц лимиты не заданы. Пришлите: /budget Категория сумма (например: /budget Еда 500)";
export const currentMonthKey = (timeZone: string) => zonedMonthKey(new Date(), timeZone);

/** Bar + the exact plan/fact/deviation line underneath it — the bar alone is never the only source of truth. */
function formatBudgetRowWithBar(row: BudgetCategoryReport, money: GelFormatter): string[] {
  const label = row.category ?? "Без категории";
  return [
    renderBarRow(label, row.effectiveLimitGel ?? 0, row.spentGel, undefined, money),
    formatBudgetCategoryLine(row, money),
  ];
}

export async function showBudget(ctx: Context, userId: number): Promise<void> {
  const settings = await getUserSettings(userId);
  const { from, to } = zonedMonthBoundaries(new Date(), settings.timezone);
  const [report, summary] = await Promise.all([
    getBudgetReport(userId, from, to, settings.timezone),
    getSummaryForRange(userId, from, to),
  ]);
  const money = moneyFor(settings);

  const lines: string[] = [];
  for (const kind of CATEGORY_KIND_ORDER) {
    const rows = report.filter((row) => row.limitGel !== null && row.kind === kind);
    if (rows.length === 0) continue;
    const formatted = rows.flatMap((row) => formatBudgetRowWithBar(row, money.format));
    lines.push(`<b>${CATEGORY_KIND_LABEL[kind]}</b>`, ...formatted, "");
  }
  const noLimit = report.filter((row) => row.limitGel === null);
  if (noLimit.length > 0) {
    lines.push("<b>Без лимита</b>", ...noLimit.map((row) => formatBudgetCategoryLine(row, money.format)), "");
  }
  if (report.length > 0) {
    const totalPlan = report.reduce((sum, row) => sum + (row.effectiveLimitGel ?? 0), 0);
    const totalSpent = report.reduce((sum, row) => sum + row.spentGel, 0);
    lines.push(`Итого по плану: ${money.format(totalPlan)}`);
    lines.push(`Итого потрачено: ${money.format(totalSpent)}`);
    if (totalPlan > 0) {
      const diff = totalSpent - totalPlan;
      const sign = diff > 0 ? "+" : "";
      const percent = Math.round((diff / totalPlan) * 100);
      lines.push(`Отклонение: ${sign}${money.format(diff)} (${sign}${percent}%)`);
    }
  }
  if (summary.income_gel > 0 || summary.expense_gel > 0) {
    if (report.length === 0) lines.push(NO_LIMITS_HINT);
    lines.push("", ...formatMonthResult(summary.income_gel, summary.expense_gel, money.format));
  }
  const warning = rateWarning(money);
  if (warning && lines.length > 0) lines.push(warning);
  while (lines[lines.length - 1] === "") lines.pop();

  const text = renderScreen({
    title: `Бюджет — ${formatPeriodLabel(from, to, settings.timezone)}`,
    lines,
    emptyText: NO_LIMITS_HINT,
  });
  await ctx.reply(text, { parse_mode: PARSE_MODE, reply_markup: mainKeyboard });
}
