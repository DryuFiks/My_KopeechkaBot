import { Bot, Context } from "grammy";
import { closeGoal, contributeToGoal, createGoal, findGoal, listGoals, type SavingsGoal } from "../db/goals";
import { trackEvent } from "../db/events";
import { refreshRatesIfStale } from "../currency";
import { getUserSettings } from "../db/settings";
import { moneyFor, userMoney } from "../displayCurrency";
import { rateWarning, type MainMoney } from "../displayMoney";
import { confirmActionKeyboard, mainKeyboard } from "../keyboards";
import { editOrReply } from "../editOrReply";
import { escapeHtml, formatGoalProgress, formatMoney, renderScreen, PARSE_MODE } from "../format";
import { recordIdempotentGuardHit } from "../metrics";
import { safe, safeCallback } from "../middleware/safe";
import { announceProgress } from "./progress";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function goalLine(goal: SavingsGoal, title: string, money: MainMoney, timeZone: string): string {
  const progress = {
    title,
    savedGel: Number(goal.saved_gel),
    targetGel: Number(goal.target_gel),
    targetDate: goal.target_date,
  };
  return formatGoalProgress(progress, timeZone, new Date(), money.format);
}

async function renderGoalsScreen(userId: number) {
  const [goals, settings] = await Promise.all([listGoals(userId), getUserSettings(userId)]);
  const money = moneyFor(settings);
  const lines = goals.map((g) => goalLine(g, `${g.id}. ${g.title}`, money, settings.timezone));
  const warning = rateWarning(money);
  if (warning && goals.length > 0) lines.push(warning);
  return renderScreen({
    title: "Цели накопления",
    lines,
    emptyText: "Целей пока нет. Создайте: /goal Название сумма [ГГГГ-ММ-ДД]",
  });
}

/** The main currency for a typed amount, or null (after telling the user) when its rate is unknown. */
async function moneyForInput(ctx: Context, userId: number): Promise<MainMoney | null> {
  await refreshRatesIfStale();
  const money = await userMoney(userId);
  if (money.ok) return money;
  await ctx.reply(`Курс ${money.wanted} сейчас недоступен — попробуйте позже.`, {
    reply_markup: mainKeyboard,
  });
  return null;
}

export function registerGoalsHandlers(bot: Bot): void {
  bot.command(
    "goal",
    safe("goal", async (ctx) => {
      const uid = ctx.from?.id;
      if (!uid) return;
      const usage = "Формат: /goal Название сумма [ГГГГ-ММ-ДД]";
      const m = /^\/goal\s+(.+?)\s+(\d+(?:[.,]\d{1,2})?)(?:\s+(\S+))?\s*$/.exec(ctx.message?.text ?? "");
      if (!m) {
        await ctx.reply(await renderGoalsScreen(uid), { parse_mode: PARSE_MODE, reply_markup: mainKeyboard });
        return;
      }
      let targetDate: string | null = null;
      if (m[3]) {
        if (!isValidCalendarDate(m[3])) {
          await ctx.reply(`Дата должна быть в формате ГГГГ-ММ-ДД. ${usage}`, { reply_markup: mainKeyboard });
          return;
        }
        targetDate = m[3];
      }
      const money = await moneyForInput(ctx, uid);
      if (!money) return;
      const amount = Number(m[2].replace(",", "."));
      await createGoal(uid, m[1].trim().slice(0, 120), money.toGel(amount), targetDate);
      await ctx.reply(`Цель накопления создана: ${formatMoney(amount, money.currency)}.`, {
        reply_markup: mainKeyboard,
      });
      await announceProgress(ctx, uid);
    }),
  );

  bot.command(
    "save",
    safe("save", async (ctx) => {
      const uid = ctx.from?.id;
      if (!uid) return;
      const m = /^\/save\s+(\d+)\s+(\d+(?:[.,]\d{1,2})?)\s*$/.exec(ctx.message?.text ?? "");
      if (!m) {
        await ctx.reply("Формат: /save ID_цели сумма", { reply_markup: mainKeyboard });
        return;
      }
      const money = await moneyForInput(ctx, uid);
      if (!money) return;
      const goal = await contributeToGoal(uid, Number(m[1]), money.toGel(Number(m[2].replace(",", "."))));
      if (!goal) {
        await ctx.reply("Цель не найдена.", { reply_markup: mainKeyboard });
        return;
      }
      trackEvent(uid, "goal_contribute", "bot");
      const { timezone } = await getUserSettings(uid);
      await ctx.reply(goalLine(goal, goal.title, money, timezone), {
        parse_mode: PARSE_MODE,
        reply_markup: mainKeyboard,
      });
      await announceProgress(ctx, uid);
    }),
  );

  bot.callbackQuery(
    "action:goals",
    safeCallback("action:goals", async (ctx) => {
      await editOrReply(ctx, await renderGoalsScreen(ctx.from.id), {
        reply_markup: mainKeyboard,
        parse_mode: PARSE_MODE,
      });
    }),
  );

  bot.command(
    "deletegoal",
    safe("deletegoal", async (ctx) => {
      const uid = ctx.from?.id;
      if (!uid) return;
      const id = Number((ctx.message?.text ?? "").split(/\s+/)[1]);
      const goal = await findGoal(uid, id);
      if (!goal) {
        await ctx.reply("Цель не найдена.", { reply_markup: mainKeyboard });
        return;
      }
      await ctx.reply(`Закрыть цель «${escapeHtml(goal.title)}»?`, {
        parse_mode: PARSE_MODE,
        reply_markup: confirmActionKeyboard(`delgoal:${id}:yes`, `delgoal:${id}:no`),
      });
    }),
  );

  bot.callbackQuery(
    /^delgoal:(\d+):(yes|no)$/,
    safeCallback("deletegoal confirm", async (ctx) => {
      if (ctx.match[2] === "no") {
        await ctx.answerCallbackQuery({ text: "Отменено" });
        await ctx.editMessageText("Действие отменено.", { reply_markup: mainKeyboard }).catch(() => {});
        return;
      }
      const closed = await closeGoal(ctx.from.id, Number(ctx.match[1]));
      if (!closed) recordIdempotentGuardHit();
      await ctx.answerCallbackQuery({ text: closed ? "Цель закрыта" : "Уже закрыта" });
      await ctx
        .editMessageText(closed ? "Цель закрыта." : "Цель уже закрыта или не найдена.", {
          reply_markup: mainKeyboard,
        })
        .catch(() => {});
    }),
  );
}
