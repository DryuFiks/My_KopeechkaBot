// MKB-073: «сверка баланса» — чистая логика без БД. Бот сравнивает свой расчётный остаток с тем,
// что пользователь реально видит на счетах, и предлагает закрыть разницу обычной операцией.

import { roundGel, type SupportedCurrency } from "./currencies";
import type { TransactionType } from "./parser";

/** Разница меньше этого (в GEL) — считаем, что всё сошлось. */
export const MATCH_EPSILON = 0.01;
export const RECON_NOTE = "Сверка баланса";
export const RECON_SOURCE = "recon";

export interface Difference {
  /** факт − расчёт: плюс — денег больше, чем в боте. */
  differenceGel: number;
  matches: boolean;
  /** Чем закрыть разницу: расход, если в боте больше, чем на деле; доход — если меньше. */
  kind: TransactionType | null;
}

export function computeDifference(calculatedGel: number, actualGel: number): Difference {
  const differenceGel = roundGel(actualGel - calculatedGel);
  if (Math.abs(differenceGel) < MATCH_EPSILON) return { differenceGel, matches: true, kind: null };
  return { differenceGel, matches: false, kind: differenceGel < 0 ? "expense" : "income" };
}

export function defaultCategory(kind: TransactionType): string {
  return kind === "expense" ? "Комиссии и потери" : "Прочее";
}

export interface Adjustment {
  type: TransactionType;
  amount: number;
  currency: SupportedCurrency;
  amountGel: number;
}

/**
 * Сумма корректировки в основной валюте пользователя. Если в ней разница округляется до нуля
 * (мелочь в дорогой валюте), записываем в GEL, чтобы не нарушить `amount > 0`.
 */
export function buildAdjustment(
  diff: Difference,
  money: { currency: SupportedCurrency; fromGel(amountGel: number): number },
): Adjustment | null {
  if (diff.kind === null) return null;
  const amountGel = roundGel(Math.abs(diff.differenceGel));
  const inMain = money.fromGel(amountGel);
  if (inMain >= 0.01) return { type: diff.kind, amount: inMain, currency: money.currency, amountGel };
  return {
    type: diff.kind,
    amount: Math.max(0.01, Math.round(amountGel * 100) / 100),
    currency: "GEL",
    amountGel,
  };
}

export interface ReconcileView {
  calculatedGel: number;
  actualGel: number;
  diff: Difference;
  category: string | null;
}

/** Экран результата сверки. `format` — вывод GEL-суммы в основной валюте. */
export function formatReconcileResult(view: ReconcileView, format: (gel: number) => string): string {
  const { calculatedGel, actualGel, diff } = view;
  const lines = [`В боте: ${format(calculatedGel)}`, `По факту: ${format(actualGel)}`];
  if (diff.matches) {
    lines.push("", "✅ Всё сходится.");
    return lines.join("\n");
  }
  const sign = diff.differenceGel > 0 ? "+" : "−";
  lines.push(`Разница: ${sign}${format(Math.abs(diff.differenceGel))}`, "");
  if (diff.kind === "expense") {
    lines.push("В боте больше, чем на деле. Скорее всего, не записаны комиссии, переводы или мелкие траты.");
  } else {
    lines.push(
      "На деле больше, чем в боте. Скорее всего, не записан доход или лишняя трата.",
      "Запись попадёт в доходы месяца.",
    );
  }
  lines.push(
    "",
    `Записать как ${diff.kind === "expense" ? "расход" : "доход"}, категория: ${view.category ?? defaultCategory(diff.kind!)}`,
  );
  return lines.join("\n");
}

export const AMOUNT_HINT =
  "Деньги, которые вы дали в долг, уже вычтены из остатка бота. Вводите только то, что реально на счетах и на руках.";

const ACTUAL_PATTERN = /^(-?\d+(?:[.,]\d{1,4})?)$/;
const MAX_ACTUAL = 1_000_000_000;

/** Реальный остаток: число, можно 0 и можно отрицательное (овердрафт). Не число — текст ошибки. */
export function parseActualBalance(raw: string): number | { error: string } {
  const match = ACTUAL_PATTERN.exec(raw.trim().replace(/\s+/g, ""));
  if (!match) return { error: "Введите остаток числом, например 1250 или 1250.50" };
  const value = Number(match[1].replace(",", "."));
  if (Math.abs(value) > MAX_ACTUAL) return { error: "Сумма слишком большая." };
  return value;
}
