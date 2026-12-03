import { Context } from "grammy";
import { getBudgetReport } from "../db/budget";
import { getUserSettings } from "../db/settings";
import type { SupportedCurrency } from "../currencies";
import { moneyFor } from "../displayCurrency";
import { rateWarning } from "../displayMoney";
import { mainKeyboard } from "../keyboards";
import {
  formatBudgetCategoryLine,
  formatPeriodLabel,
  renderScreen,
  PARSE_MODE,
  type GelFormatter,
} from "../format";
import { renderBarRow } from "../charts";
import { zonedMonthBoundaries } from "../timezone";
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
export const monthStart = (timeZone = "Asia/Tbilisi") => zonedMonthBoundaries(new Date(), timeZone).from;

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
  const report = await getBudgetReport(userId, from, to, settings.timezone);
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
  const warning = rateWarning(money);
  if (warning && report.length > 0) lines.push(warning);
  while (lines[lines.length - 1] === "") lines.pop();

  const text = renderScreen({
    title: `Бюджет — ${formatPeriodLabel(from, to, settings.timezone)}`,
    lines,
    emptyText:
      "На этот месяц лимиты не заданы. Пришлите: /budget Категория сумма (например: /budget Еда 500)",
  });
  await ctx.reply(text, { parse_mode: PARSE_MODE, reply_markup: mainKeyboard });
}
