import { Bot } from "grammy";
import { getSummaryForRange } from "../db";
import { getBudgetRemainingForRange } from "../db/budget";
import { getUserSettings } from "../db/settings";
import { moneyFor } from "../displayCurrency";
import { rateWarning, type MainMoney } from "../displayMoney";
import { periodSwitchKeyboard } from "../keyboards/period";
import { editOrReply } from "../editOrReply";
import {
  formatDateShort,
  formatDelta,
  formatPercentDelta,
  formatPeriodLabel,
  renderScreen,
  PARSE_MODE,
} from "../format";
import { periodRange, previousPeriodRange, PeriodUnit } from "../period";
import { safeCallback } from "../middleware/safe";

function isPeriodUnit(value: string): value is PeriodUnit {
  return value === "month" || value === "quarter" || value === "year";
}

function formatKpiLine(
  label: string,
  currentGel: number,
  previousGel: number,
  money: MainMoney,
  suffix = "",
): string {
  const delta = formatDelta(money.fromGel(currentGel - previousGel), money.currency);
  return `${label}: ${money.format(currentGel)} (${delta}, ${formatPercentDelta(currentGel, previousGel)}${suffix})`;
}

async function renderDashboard(userId: number, unit: PeriodUnit, offset: number) {
  const settings = await getUserSettings(userId);
  const now = new Date();
  const { from, to } = periodRange(unit, offset, now, settings.timezone);
  const prev = previousPeriodRange(unit, offset, now, settings.timezone);

  const [current, previous, budgetRemaining] = await Promise.all([
    getSummaryForRange(userId, from, to),
    getSummaryForRange(userId, prev.from, prev.to),
    getBudgetRemainingForRange(userId, from, to, settings.timezone),
  ]);

  const netFlow = current.income_gel - current.expense_gel;
  const prevNetFlow = previous.income_gel - previous.expense_gel;
  const money = moneyFor(settings);

  const lines = [
    formatKpiLine("Доходы", current.income_gel, previous.income_gel, money, " к пред. периоду"),
    formatKpiLine("Расходы", current.expense_gel, previous.expense_gel, money),
    formatKpiLine("Чистый поток", netFlow, prevNetFlow, money),
    budgetRemaining === null
      ? "Остаток бюджета: лимиты не заданы"
      : `Остаток бюджета: ${money.format(budgetRemaining)}`,
  ];
  const warning = rateWarning(money);
  if (warning) lines.push(warning);
  if (current.unconverted_count > 0) {
    lines.push(`⚠️ ${current.unconverted_count} операц. без курса — не учтены в суммах`);
  }
  lines.push("", `Обновлено: ${formatDateShort(now, settings.timezone)}`);

  const text = renderScreen({ title: `Дашборд — ${formatPeriodLabel(from, to, settings.timezone)}`, lines });
  const keyboard = periodSwitchKeyboard("dash", unit, offset, "menu:analytics");
  return { text, keyboard };
}

export function registerDashboardHandlers(bot: Bot): void {
  bot.callbackQuery(
    "action:dashboard",
    safeCallback("action:dashboard", async (ctx) => {
      const { text, keyboard } = await renderDashboard(ctx.from.id, "month", 0);
      await editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });
    }),
  );

  bot.callbackQuery(
    /^dash:(month|quarter|year):(-?\d+)$/,
    safeCallback("dash:period", async (ctx) => {
      const unit = ctx.match[1];
      if (!isPeriodUnit(unit)) {
        await ctx.answerCallbackQuery({ text: "Неизвестный период", show_alert: true });
        return;
      }
      const { text, keyboard } = await renderDashboard(ctx.from.id, unit, Number(ctx.match[2]));
      await editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });
    }),
  );
}
