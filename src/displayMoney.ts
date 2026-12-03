// The user's main currency (MKB-065): every stored/aggregated amount is GEL; screens show it, and
// amounts typed without an explicit currency (limits, goals) are read, in the main currency.
// Pure — the rate is passed in; displayCurrency.ts binds it to the live rate cache.

import { roundGel, type SupportedCurrency } from "./currencies";
import { formatMoney, type GelFormatter } from "./format";

export interface MainMoney {
  /** Currency actually used on screen: `wanted`, or GEL when its rate is unknown. */
  currency: SupportedCurrency;
  wanted: SupportedCurrency;
  /** false — the rate is unavailable: amounts are shown in GEL, never guessed. */
  ok: boolean;
  fromGel(amountGel: number): number;
  toGel(amount: number): number;
  format: GelFormatter;
}

/** `rate` is how many GEL one unit of `wanted` is worth (at the user's exchanger factor). */
export function mainMoney(wanted: SupportedCurrency, rate: number | null): MainMoney {
  const ok = wanted === "GEL" || (rate !== null && rate > 0);
  const currency = ok ? wanted : "GEL";
  const unit = currency === "GEL" ? 1 : (rate as number);
  const fromGel = (amountGel: number): number => Math.round((amountGel / unit) * 100) / 100;
  return {
    currency,
    wanted,
    ok,
    fromGel,
    toGel: (amount) => roundGel(amount * unit),
    format: (amountGel) => formatMoney(fromGel(amountGel), currency),
  };
}

export function rateWarning(money: MainMoney): string | null {
  return money.ok ? null : `⚠️ Курс для отображения в ${money.wanted} недоступен — суммы показаны в GEL`;
}
