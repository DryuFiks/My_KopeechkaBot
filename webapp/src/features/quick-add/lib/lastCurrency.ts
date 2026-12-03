import { CURRENCIES, type Currency } from "@/shared/lib/money";

const KEY = "kb.lastCurrency";

/**
 * Последняя валюта ввода — удобство на этом устройстве; хранилище может быть недоступно.
 * Помнится вместе с основной валютой: сменили основную — снова предлагаем её.
 */
export function readLastCurrency(main: Currency): Currency | null {
  try {
    const [last, savedFor] = (localStorage.getItem(KEY) ?? "").split("|");
    return savedFor === main && CURRENCIES.includes(last as Currency) ? (last as Currency) : null;
  } catch {
    return null;
  }
}

export function saveLastCurrency(c: Currency, main: Currency): void {
  try {
    localStorage.setItem(KEY, `${c}|${main}`);
  } catch {
    // Нет хранилища — в следующий раз будет основная валюта.
  }
}
