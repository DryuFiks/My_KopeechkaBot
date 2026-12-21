// MKB-073: мастер «Сверка баланса» — реальный остаток → разница → корректировка обычной операцией.

import { Bot, Context, InlineKeyboard } from "grammy";
import { updateUserSettings } from "../db/settings";
import { getBalanceOverview } from "../db";
import { saveBalanceCheck } from "../db/balanceChecks";
import { getCategoryOptions } from "../categoryOptions";
import { refreshRatesIfStale } from "../currency";
import { userMoney } from "../displayCurrency";
import { rateWarning } from "../displayMoney";
import { editOrReply } from "../editOrReply";
import { flows, loanFlows, reconcileFlows, type ReconcileFlow } from "../features/common";
import { formatBalanceOverview } from "../format";
import { cancelKeyboard, mainKeyboard, undoKeyboard } from "../keyboards";
import {
  reconcileCategoryKeyboard,
  reconcileConfirmKeyboard,
  reconcileMatchKeyboard,
} from "../keyboards/reconcile";
import { recordIdempotentGuardHit } from "../metrics";
import { safe, safeCallback } from "../middleware/safe";
import {
  AMOUNT_HINT,
  buildAdjustment,
  computeDifference,
  defaultCategory,
  formatReconcileResult,
  parseActualBalance,
} from "../reconcileRules";

const STALE = "Сценарий уже завершён или отменён";

/** Starts the wizard; shared by the menu button and /reconcile. */
export async function startReconcile(ctx: Context, uid: number): Promise<void> {
  await refreshRatesIfStale();
  const [overview, money] = await Promise.all([getBalanceOverview(uid), userMoney(uid)]);
  if (!money.ok) {
    await ctx.reply(`${rateWarning(money)}\nСверка возможна, когда известен курс. Попробуйте позже.`, {
      reply_markup: mainKeyboard,
    });
    return;
  }
  flows.delete(uid);
  loanFlows.delete(uid);
  reconcileFlows.set(uid, { stage: "amount", calculatedGel: overview.totalGel });
  const lines = [
    "⚖️ Сверка баланса",
    `В боте сейчас: ${money.format(overview.totalGel)}`,
    "",
    `Сколько на самом деле на всех счетах и на руках, в ${money.currency}? Напишите число.`,
    AMOUNT_HINT,
  ];
  if (overview.unconvertedByCurrency.length > 0) {
    lines.push(
      "",
      "⚠️ В боте есть операции в валюте без курса. Они не входят в остаток, разница может быть неточной.",
    );
  }
  await editOrReply(ctx, lines.join("\n"), { reply_markup: cancelKeyboard });
}

async function confirmScreen(uid: number, flow: ReconcileFlow) {
  const money = await userMoney(uid);
  const diff = computeDifference(flow.calculatedGel!, flow.actualGel!);
  const category = diff.kind ? (flow.category ?? defaultCategory(diff.kind)) : null;
  const text = formatReconcileResult(
    { calculatedGel: flow.calculatedGel!, actualGel: flow.actualGel!, diff, category },
    money.format,
  );
  return { text, reply_markup: diff.kind ? reconcileConfirmKeyboard(diff.kind) : reconcileMatchKeyboard };
}

/** Called by the single text handler while the wizard is open. */
export async function handleReconcileText(
  ctx: Context,
  uid: number,
  flow: ReconcileFlow,
  text: string,
): Promise<void> {
  if (flow.stage !== "amount") {
    await ctx.reply("Используйте кнопки выше.", { reply_markup: cancelKeyboard });
    return;
  }
  const value = parseActualBalance(text);
  if (typeof value !== "number") {
    await ctx.reply(value.error, { reply_markup: cancelKeyboard });
    return;
  }
  const money = await userMoney(uid);
  if (!money.ok) {
    await ctx.reply("Курс сейчас недоступен. Попробуйте позже.", { reply_markup: cancelKeyboard });
    return;
  }
  flow.actualGel = money.toGel(value);
  flow.stage = "confirm";
  const screen = await confirmScreen(uid, flow);
  await ctx.reply(screen.text, { reply_markup: screen.reply_markup });
}

async function openFlow(ctx: Context, stage: ReconcileFlow["stage"]): Promise<ReconcileFlow | null> {
  const flow = ctx.from ? reconcileFlows.get(ctx.from.id) : undefined;
  if (flow?.stage === stage) return flow;
  await ctx.answerCallbackQuery({ text: STALE, show_alert: true });
  return null;
}

export function registerReconcileHandlers(bot: Bot): void {
  // MKB-075: the monthly reminder is switched off from the message itself.
  bot.callbackQuery(
    "recon:off",
    safeCallback("recon:off", async (ctx) => {
      await updateUserSettings(ctx.from.id, { remindReconcile: false });
      await ctx.answerCallbackQuery({
        text: "Напоминание о сверке выключено. Включить — /settings",
        show_alert: true,
      });
      await ctx.editMessageReplyMarkup({ reply_markup: new InlineKeyboard() }).catch(() => {});
    }),
  );

  bot.callbackQuery(
    "action:reconcile",
    safeCallback("action:reconcile", async (ctx) => {
      await startReconcile(ctx, ctx.from.id);
    }),
  );

  bot.command(
    "reconcile",
    safe("/reconcile", async (ctx) => {
      if (ctx.from) await startReconcile(ctx, ctx.from.id);
    }),
  );

  bot.callbackQuery(
    "recon:cats",
    safeCallback("recon:cats", async (ctx) => {
      const flow = await openFlow(ctx, "confirm");
      if (!flow) return;
      const kind = computeDifference(flow.calculatedGel!, flow.actualGel!).kind;
      if (!kind) return;
      flow.categoryOptions = await getCategoryOptions(ctx.from.id, kind);
      flow.stage = "category";
      await editOrReply(ctx, "Выберите категорию для записи:", {
        reply_markup: reconcileCategoryKeyboard(flow.categoryOptions),
      });
    }),
  );

  bot.callbackQuery(
    /^recon:cat:(\d+)$/,
    safeCallback("recon:cat", async (ctx) => {
      const flow = await openFlow(ctx, "category");
      if (!flow) return;
      const name = flow.categoryOptions?.[Number(ctx.match[1])];
      if (!name) {
        await ctx.answerCallbackQuery({
          text: "Эта категория больше не действует, выберите другую",
          show_alert: true,
        });
        return;
      }
      flow.category = name;
      flow.stage = "confirm";
      const screen = await confirmScreen(ctx.from.id, flow);
      await editOrReply(ctx, screen.text, { reply_markup: screen.reply_markup });
    }),
  );

  bot.callbackQuery(
    "recon:back",
    safeCallback("recon:back", async (ctx) => {
      const flow = await openFlow(ctx, "category");
      if (!flow) return;
      flow.stage = "confirm";
      const screen = await confirmScreen(ctx.from.id, flow);
      await editOrReply(ctx, screen.text, { reply_markup: screen.reply_markup });
    }),
  );

  bot.callbackQuery(
    /^recon:(save|note)$/,
    safeCallback("recon:save", async (ctx) => {
      // Taken out synchronously, before any await, so a double tap can't record two corrections.
      const uid = ctx.from.id;
      const flow = reconcileFlows.get(uid);
      if (flow?.stage !== "confirm") {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: STALE, show_alert: true });
        return;
      }
      reconcileFlows.delete(uid);

      const money = await userMoney(uid);
      const diff = computeDifference(flow.calculatedGel!, flow.actualGel!);
      const raw = ctx.match[1] === "save" ? buildAdjustment(diff, money) : null;
      const adjustment = raw ? { ...raw, category: flow.category ?? defaultCategory(raw.type) } : null;
      const { transactionId } = await saveBalanceCheck(uid, {
        actualGel: flow.actualGel!,
        calculatedGel: flow.calculatedGel!,
        differenceGel: diff.differenceGel,
        adjustment,
      });

      const overview = await getBalanceOverview(uid);
      const head = adjustment
        ? `Записано: ${adjustment.type === "expense" ? "расход" : "доход"} ${money.format(adjustment.amountGel)}, категория «${adjustment.category}».`
        : diff.matches
          ? "Сверка сохранена: всё сходится."
          : "Сверка сохранена, баланс не менялся.";
      const text = [head, formatBalanceOverview(overview, money.format)].join("\n\n");
      await ctx.answerCallbackQuery({ text: "Сохранено" });
      await editOrReply(ctx, text, {
        reply_markup: transactionId ? undoKeyboard(transactionId) : mainKeyboard,
      });
    }),
  );
}
