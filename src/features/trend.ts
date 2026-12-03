import { Bot } from "grammy";
import { getExpenseSeries, getSummaryForRange } from "../db";
import { getUserSettings } from "../db/settings";
import { moneyFor } from "../displayCurrency";
import { rateWarning } from "../displayMoney";
import { periodSwitchKeyboard } from "../keyboards/period";
import { editOrReply } from "../editOrReply";
import { renderTrendLine } from "../charts";
import { periodRange, previousPeriodRange, PeriodUnit } from "../period";
import { zonedToday } from "../timezone";
import { formatDelta, formatPercentDelta, formatPeriodLabel, renderScreen, PARSE_MODE } from "../format";
import { safeCallback } from "../middleware/safe";

function isPeriodUnit(value: string): value is PeriodUnit {
  return value === "month" || value === "quarter" || value === "year";
}

async function renderTrend(userId: number, unit: PeriodUnit, offset: number) {
  const settings = await getUserSettings(userId);
  const now = new Date();
  const { from, to } = periodRange(unit, offset, now, settings.timezone);
  const prev = previousPeriodRange(unit, offset, now, settings.timezone);
  // A month is shown day-by-day; a quarter/year would be too many points at that
  // granularity, so those roll up to one point per month instead.
  const granularity = unit === "month" ? "day" : "month";

  const [series, current, previous] = await Promise.all([
    getExpenseSeries(userId, from, to, granularity, settings.timezone),
    getSummaryForRange(userId, from, to),
    getSummaryForRange(userId, prev.from, prev.to),
  ]);

  const points = series.map((point) => {
    const zoned = zonedToday(settings.timezone, point.bucket);
    return {
      label: granularity === "day" ? String(zoned.day) : String(zoned.month),
      valueGel: point.amountGel,
    };
  });

  const money = moneyFor(settings);
  const delta = formatDelta(money.fromGel(current.expense_gel - previous.expense_gel), money.currency);
  const lines = [
    renderTrendLine(points, money.format),
    "",
    `Расходы за период: ${money.format(current.expense_gel)}`,
    `К предыдущему периоду: ${delta} (${formatPercentDelta(current.expense_gel, previous.expense_gel)})`,
  ];
  const warning = rateWarning(money);
  if (warning) lines.push(warning);

  const text = renderScreen({
    title: `Динамика расходов — ${formatPeriodLabel(from, to, settings.timezone)}`,
    lines,
  });
  const keyboard = periodSwitchKeyboard("trend", unit, offset, "menu:analytics");
  return { text, keyboard };
}

export function registerTrendHandlers(bot: Bot): void {
  bot.callbackQuery(
    "action:trend",
    safeCallback("action:trend", async (ctx) => {
      const { text, keyboard } = await renderTrend(ctx.from.id, "month", 0);
      await editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });
    }),
  );

  bot.callbackQuery(
    /^trend:(month|quarter|year):(-?\d+)$/,
    safeCallback("trend:period", async (ctx) => {
      const unit = ctx.match[1];
      if (!isPeriodUnit(unit)) {
        await ctx.answerCallbackQuery({ text: "Неизвестный период", show_alert: true });
        return;
      }
      const { text, keyboard } = await renderTrend(ctx.from.id, unit, Number(ctx.match[2]));
      await editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });
    }),
  );
}
