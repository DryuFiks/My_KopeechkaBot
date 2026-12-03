import { effectiveRateToGel, type SupportedCurrency } from "./currencies";
import { getRateInfo } from "./currency";
import { getUserSettings, type UserSettings } from "./db/settings";
import { mainMoney, type MainMoney } from "./displayMoney";

/** GEL value of one unit of `currency` at the user's exchanger rate; null if the rate is unknown. */
export function gelPerUnit(currency: SupportedCurrency, factor: number): number | null {
  if (currency === "GEL") return 1;
  const official = getRateInfo(currency).rateToGel;
  return official === null ? null : effectiveRateToGel(official, currency, factor);
}

export function moneyFor(settings: Pick<UserSettings, "displayCurrency" | "exchangeFactor">): MainMoney {
  const { displayCurrency, exchangeFactor } = settings;
  return mainMoney(displayCurrency, gelPerUnit(displayCurrency, exchangeFactor));
}

export async function userMoney(userId: number): Promise<MainMoney> {
  return moneyFor(await getUserSettings(userId));
}
