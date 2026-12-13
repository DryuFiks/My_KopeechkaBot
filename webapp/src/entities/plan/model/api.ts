import { api } from "@/shared/api/client";
import { setMainMoney, type Currency } from "@/shared/lib/money";

export type IncomeMode = "fixed" | "range" | "actual";

export interface Income {
  id: number;
  name: string;
  mode: IncomeMode;
  amount: number | null;
  minAmount: number | null;
  maxAmount: number | null;
  currency: Currency;
  payDay: number | null;
  receivedThisMonth: number | null;
  expectedAmount: number;
}

export interface PlannedExpense {
  id: number;
  name: string;
  amount: number;
  currency: Currency;
  dueDay: number | null;
}

export interface PlanData {
  displayCurrency: Currency;
  exchangeFactor: number;
  onboarded: boolean;
  incomes: Income[];
  expenses: PlannedExpense[];
}

export type AllowanceStatus = "ok" | "tight" | "over";

export interface PlanSummary {
  displayCurrency: Currency;
  exchangeFactor: number;
  /** Плановый (ожидаемый) доход месяца — «фикса»; в доступные деньги не входит. */
  incomeGel: number;
  /** Остаток, пришедший из прошлых месяцев. */
  carryOverGel: number;
  /** Доход, который реально поступил в этом месяце. */
  factIncomeGel: number;
  expenseGel: number;
  /** carryOver + factIncome − expense. */
  balanceGel: number;
  /** Сколько было в долгу у других на начало месяца и как это изменилось за месяц (MKB-071). */
  lentBeforeGel: number;
  loanNetGel: number;
  mandatoryGel: number;
  debtMinimumsGel: number;
  freeMonthGel: number;
  plannedPerDayGel: number;
  daysLeft: number;
  today: { remainingGel: number; perDayGel: number; status: AllowanceStatus };
  /** Сумма на сегодня, зафиксированная до сегодняшних трат, и что из неё уже потрачено (MKB-051). */
  day: { allowanceGel: number; spentGel: number; leftGel: number; share: number };
  /** Дней подряд с записью или отметкой «трат не было» (MKB-060). */
  streakDays: number;
  ratesMissing: boolean;
  /** GEL за 1 единицу основной валюты по курсу обменника; null — курса нет, показываем лари. */
  displayRateGel: number | null;
  goalTemplates: GoalTemplate[];
  categoryLimits: CategoryLimit[];
}

export interface GoalTemplate {
  code: "cushion" | "vacation" | "purchase";
  title: string;
  targetGel: number;
  monthlyGel: number;
  months: number;
}

export interface CategoryLimit {
  category: string;
  limitGel: number;
}

export interface Settings {
  displayCurrency: Currency;
  exchangeFactor: number;
  displayRateGel: number | null;
  timezone: string;
  onboarded: boolean;
  /** Вечернее напоминание «записать траты?» (MKB-057); по умолчанию выключено. */
  remindEvening: boolean;
  remindHour: number;
  /** Итоги недели по воскресеньям (MKB-058); по умолчанию выключены. */
  weeklyDigest: boolean;
}

export type SettingsPatch = Partial<
  Pick<Settings, "displayCurrency" | "exchangeFactor" | "remindEvening" | "remindHour" | "weeklyDigest">
>;

export interface NewIncome {
  name: string;
  mode: IncomeMode;
  currency: Currency;
  amount?: number;
  minAmount?: number;
  maxAmount?: number;
  payDay?: number;
}

export interface NewExpense {
  name: string;
  amount: number;
  currency: Currency;
  dueDay?: number;
}

export const fetchPlan = () => api.get<PlanData>("/plan");
/** Любой ответ с курсом основной валюты обновляет то, как показываются суммы. */
async function withMainMoney<T extends { displayCurrency: Currency; displayRateGel: number | null }>(
  request: Promise<T>,
): Promise<T> {
  const data = await request;
  setMainMoney(data.displayCurrency, data.displayRateGel);
  return data;
}

export const fetchSummary = () => withMainMoney(api.get<PlanSummary>("/plan/summary"));
export const addIncome = (i: NewIncome) => api.post<Income>("/plan/income", i);
export const removeIncome = (id: number) => api.delete<{ deleted: boolean }>(`/plan/income/${id}`);
export const markReceived = (id: number, amount: number) =>
  api.put<{ ok: true }>(`/plan/income/${id}/receipt`, { amount });
export const addExpense = (e: NewExpense) => api.post<PlannedExpense>("/plan/expense", e);
export const removeExpense = (id: number) => api.delete<{ deleted: boolean }>(`/plan/expense/${id}`);

export const fetchSettings = () => withMainMoney(api.get<Settings>("/settings"));
export const updateSettings = (patch: SettingsPatch) => withMainMoney(api.put<Settings>("/settings", patch));
export const completeOnboarding = () => withMainMoney(api.post<Settings>("/onboarding/complete", {}));
export const applyBudget = (limits: CategoryLimit[]) =>
  api.post<{ applied: number }>("/plan/apply-budget", { limits });
export const eraseAccount = () => api.post<{ removed: number }>("/account/erase", { confirm: true });
export const resetOnboarding = () => withMainMoney(api.post<Settings>("/onboarding/reset", {}));
