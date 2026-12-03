// How operations and period summaries look in the chat. Pure (the Transaction import is type-only).

import type { PeriodSummary, Transaction } from "./db";
import { rateWarning, type MainMoney } from "./displayMoney";
import { escapeHtml, formatDateShort, formatPeriodLabel, formatSignedAmount, renderScreen } from "./format";

/** The operation in its own currency, plus its value in the main currency when they differ. */
export function formatTx(tx: Transaction, money: MainMoney, timeZone: string): string {
  const amountText = formatSignedAmount(tx.type, tx.amount, tx.currency);
  let converted = "";
  if (tx.amount_gel === null) converted = "  (курс недоступен)";
  else if (tx.currency !== money.currency) converted = `  (≈ ${money.format(Number(tx.amount_gel))})`;
  const cat = tx.category ? ` [${escapeHtml(tx.category)}]` : "";
  const note = tx.note ? ` — ${escapeHtml(tx.note)}` : "";
  return `${escapeHtml(formatDateShort(tx.created_at, timeZone))}  ${amountText}${cat}${note}${converted}`;
}

export function formatSummary(
  title: string,
  from: Date,
  to: Date,
  summary: PeriodSummary,
  money: MainMoney,
  timeZone: string,
): string {
  const lines = [
    formatPeriodLabel(from, to, timeZone),
    "",
    `Доходы: +${money.format(summary.income_gel)}`,
    `Расходы: -${money.format(summary.expense_gel)}`,
    `Баланс: ${money.format(summary.balance_gel)}`,
    `Операций: ${summary.operation_count}`,
  ];
  const warning = rateWarning(money);
  if (warning) lines.push(warning);
  if (summary.unconverted_count > 0) {
    lines.push(`⚠️ ${summary.unconverted_count} операц. без курса — не учтены в сумме`);
  }
  return renderScreen({ title, lines });
}
