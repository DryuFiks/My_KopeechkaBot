import { useSyncExternalStore } from "react";
import { getMainMoney, subscribeMainMoney, type MainMoney } from "./money";

/** Подписка корня приложения: смена основной валюты сразу перерисовывает все суммы. */
export function useMainMoney(): MainMoney {
  return useSyncExternalStore(subscribeMainMoney, getMainMoney);
}
