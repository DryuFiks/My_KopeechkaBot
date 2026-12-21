// MKB-075: «/fee 3 gel перевод на tbc» — комиссия за перевод между своими счетами.
// Сам перевод в учёт не попадает (деньги остаются вашими), расходом записывается только комиссия.

import type { SupportedCurrency } from "./currencies";
import { isParseError, parseAmountLine } from "./parser";

export const FEE_CATEGORY = "Комиссии";
export const FEE_DEFAULT_NOTE = "Комиссия за перевод";
export const FEE_USAGE =
  "Перевод между своими счетами в учёт не попадает, записывается только комиссия.\nНапишите: /fee 3 gel перевод на tbc\n(сумма, валюта и комментарий по желанию; без валюты берётся основная)";

export interface ParsedFee {
  amount: number;
  currency: SupportedCurrency;
  note: string;
}

/** `args` — всё после «/fee». */
export function parseFee(args: string, defaultCurrency: SupportedCurrency): ParsedFee | { error: string } {
  if (!args.trim()) return { error: FEE_USAGE };
  const parsed = parseAmountLine(args, defaultCurrency);
  if (isParseError(parsed)) return parsed;
  // Парсер считает первое слово после суммы категорией; здесь категория всегда одна — «Комиссии».
  const note = [parsed.category, parsed.note].filter(Boolean).join(" ").slice(0, 200);
  return { amount: parsed.amount, currency: parsed.currency, note: note || FEE_DEFAULT_NOTE };
}
