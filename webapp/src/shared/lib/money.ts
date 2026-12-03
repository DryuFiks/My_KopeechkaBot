export type Currency = "GEL" | "KZT" | "TRY" | "RUB" | "USD";

export const CURRENCIES: Currency[] = ["GEL", "KZT", "TRY", "RUB", "USD"];

export const CURRENCY_SIGN: Record<Currency, string> = { GEL: "₾", KZT: "₸", TRY: "₺", RUB: "₽", USD: "$" };

function fmt(amount: number): string {
  return amount.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Неразрывный пробел: число и знак валюты не переносятся на разные строки. */
const NBSP = "\u00a0";

export function formatMoney(amount: number, currency: Currency): string {
  return `${fmt(amount)}${NBSP}${CURRENCY_SIGN[currency]}`;
}

/*
 * Основная валюта (MKB-065). Сервер хранит и отдаёт суммы в лари; показываем и принимаем их
 * в основной валюте пользователя. Значение приходит вместе с настройками (entities/plan).
 * `gelPerUnit` — сколько GEL стоит 1 единица валюты по курсу обменника.
 */
export interface MainMoney {
  currency: Currency;
  gelPerUnit: number;
}

let main: MainMoney = { currency: "GEL", gelPerUnit: 1 };
const listeners = new Set<() => void>();

/** Курса нет — честно показываем и принимаем лари, а не выдуманное число. */
export function setMainMoney(currency: Currency, gelPerUnit: number | null): void {
  const known = currency !== "GEL" && gelPerUnit !== null && gelPerUnit > 0;
  const next: MainMoney = known ? { currency, gelPerUnit } : { currency: "GEL", gelPerUnit: 1 };
  if (next.currency === main.currency && next.gelPerUnit === main.gelPerUnit) return;
  main = next;
  listeners.forEach((notify) => notify());
}

export const getMainMoney = (): MainMoney => main;

export function subscribeMainMoney(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

export const mainCurrency = (): Currency => main.currency;
export const mainSign = (): string => CURRENCY_SIGN[main.currency];

/** Лари → основная валюта (2 знака), например чтобы подставить сумму в поле ввода. */
export const fromGel = (amountGel: number): number => Math.round((amountGel / main.gelPerUnit) * 100) / 100;

/** Введённое в основной валюте → лари; 4 знака, чтобы сумма возвращалась без искажений. */
export const toGel = (amount: number): number => Math.round(amount * main.gelPerUnit * 10_000) / 10_000;

/** Показывает сумму, хранимую в GEL, в основной валюте пользователя. */
export function formatMain(amountGel: number): string {
  return formatMoney(amountGel / main.gelPerUnit, main.currency);
}

export function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((part / total) * 100));
}
