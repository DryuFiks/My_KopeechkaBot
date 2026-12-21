import { Bot } from "grammy";
import { deleteTransactionById, getBalanceOverview, insertTransaction } from "../db";
import { cancelKeyboard, flowConfirmKeyboard, mainKeyboard, undoKeyboard } from "../keyboards";
import { convertToGel, refreshRatesIfStale } from "../currency";
import { getUserSettings } from "../db/settings";
import { userMoney } from "../displayCurrency";
import { trackEvent } from "../db/events";
import { announceProgress } from "../features/progress";
import { parseAmountLine, parseBareAmount, parseTransactionMessage, isParseError } from "../parser";
import { formatBalanceOverview, formatSignedAmount, PARSE_MODE } from "../format";
import { flows, loanFlows, reconcileFlows } from "../features/common";
import { handleReconcileText, registerReconcileHandlers } from "./reconcileFlow";
import { handleLoanText, registerLoanFlowHandlers } from "./loanFlow";
import { amountPrompt, confirmText, registerAddFlowHandlers } from "./addFlow";
import { recordIdempotentGuardHit } from "../metrics";
import { safe, safeCallback } from "../middleware/safe";

/**
 * The single message:text handler for the bot: drives the multi-step add-transaction
 * wizard (Flow) when one is active, and otherwise keeps the classic one-line
 * "-150 gel еда обед" format working as a quick path.
 */
export function registerTextFlowHandlers(bot: Bot): void {
  registerAddFlowHandlers(bot);
  registerLoanFlowHandlers(bot);
  registerReconcileHandlers(bot);

  bot.on(
    "message:text",
    safe("text flow", async (ctx) => {
      const uid = ctx.from?.id;
      const text = ctx.message.text.trim();
      if (!uid || text.startsWith("/")) return;

      const recon = reconcileFlows.get(uid);
      if (recon) {
        await handleReconcileText(ctx, uid, recon, text);
        return;
      }

      const loan = loanFlows.get(uid);
      if (loan) {
        await handleLoanText(ctx, uid, loan, text);
        return;
      }

      const flow = flows.get(uid);
      if (flow) {
        if (flow.stage === "currency") {
          await ctx.reply("Сначала выбери валюту кнопкой выше.", { reply_markup: cancelKeyboard });
          return;
        }

        if (flow.stage === "category" || flow.stage === "newCategory") {
          const name = text.trim().slice(0, 60);
          if (!name) {
            await ctx.reply("Пришлите название категории или выберите из списка.", {
              reply_markup: cancelKeyboard,
            });
            return;
          }
          flow.category = name;
          flow.stage = "amount";
          await ctx.reply(amountPrompt(flow), { reply_markup: cancelKeyboard });
          return;
        }

        if (flow.stage === "amount") {
          const bare = parseBareAmount(text);
          if (!isParseError(bare)) {
            flow.amount = bare;
            flow.stage = "confirm";
            await ctx.reply(confirmText(flow), { reply_markup: flowConfirmKeyboard(Boolean(flow.note)) });
            return;
          }
          // Still understand the classic one-liner ("25 gel еда обед") at this step.
          const parsed = parseAmountLine(text, flow.currency);
          if (isParseError(parsed)) {
            await ctx.reply(bare.error, { reply_markup: cancelKeyboard });
            return;
          }
          flow.amount = parsed.amount;
          flow.currency = parsed.currency;
          if (parsed.category) flow.category = parsed.category;
          if (parsed.note) flow.note = parsed.note;
          flow.stage = "confirm";
          await ctx.reply(confirmText(flow), { reply_markup: flowConfirmKeyboard(Boolean(flow.note)) });
          return;
        }

        if (flow.stage === "comment") {
          flow.note = text.slice(0, 200);
          flow.stage = "confirm";
          await ctx.reply(confirmText(flow), { reply_markup: flowConfirmKeyboard(true) });
          return;
        }

        // stage === "confirm" — stray text instead of a button tap; the flow stays as-is.
        await ctx.reply("Используйте кнопки ниже, чтобы сохранить или отменить.", {
          reply_markup: flowConfirmKeyboard(Boolean(flow.note)),
        });
        return;
      }

      // No active wizard — keep the classic one-line format working as a quick path.
      const { displayCurrency, exchangeFactor } = await getUserSettings(uid);
      const parsed = parseTransactionMessage(text, displayCurrency);
      if (isParseError(parsed)) {
        await ctx.reply(parsed.error, { reply_markup: mainKeyboard });
        return;
      }
      await refreshRatesIfStale();
      const gel = convertToGel(parsed.amount, parsed.currency, exchangeFactor);
      const saved = await insertTransaction({
        userId: uid,
        type: parsed.type,
        amount: parsed.amount,
        currency: parsed.currency,
        amountGel: gel,
        category: parsed.category,
        note: parsed.note,
      });
      trackEvent(uid, "tx_created", "bot");
      await ctx.reply("Операция записана.", { reply_markup: undoKeyboard(saved.id) });
      await announceProgress(ctx, uid);
    }),
  );

  bot.callbackQuery(
    /^cat:(none|\d+)$/,
    safeCallback("cat select", async (ctx) => {
      const uid = ctx.from?.id;
      const flow = uid ? flows.get(uid) : undefined;
      if (!uid || !flow || flow.stage !== "category") {
        await ctx.answerCallbackQuery({ text: "Сценарий уже завершён или отменён", show_alert: true });
        return;
      }
      const raw = ctx.match[1];
      if (raw === "none") {
        flow.category = null;
      } else {
        const name = flow.categoryOptions?.[Number(raw)];
        if (!name) {
          await ctx.answerCallbackQuery({
            text: "Эта категория больше не действует, выбери другую",
            show_alert: true,
          });
          return;
        }
        flow.category = name;
      }
      flow.stage = "amount";
      await ctx.answerCallbackQuery();
      await ctx.editMessageText(amountPrompt(flow), { reply_markup: cancelKeyboard }).catch(() => {});
    }),
  );

  bot.callbackQuery(
    /^flow:(save|cancel)$/,
    safeCallback("flow callback", async (ctx) => {
      const uid = ctx.from?.id;
      const match = ctx.match;
      if (!uid || !match) {
        await ctx.answerCallbackQuery({ text: "Не удалось определить действие", show_alert: true });
        return;
      }
      if (match[1] === "cancel") {
        flows.delete(uid);
        reconcileFlows.delete(uid);
        loanFlows.delete(uid);
        await ctx.answerCallbackQuery({ text: "Отменено" });
        await ctx.editMessageText("Действие отменено.", { reply_markup: mainKeyboard }).catch(() => {});
        return;
      }

      // Delete the flow synchronously, before any await, so a duplicate callback
      // delivery or a fast double-tap can't insert the same transaction twice.
      const flow = flows.get(uid);
      flows.delete(uid);
      if (!flow?.amount || !flow.currency) {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: "Нет операции для сохранения", show_alert: true });
        return;
      }

      await refreshRatesIfStale();
      const { exchangeFactor } = await getUserSettings(uid);
      const gel = convertToGel(flow.amount, flow.currency, exchangeFactor);
      const saved = await insertTransaction({
        userId: uid,
        type: flow.type,
        amount: flow.amount,
        currency: flow.currency,
        amountGel: gel,
        category: flow.category ?? null,
        note: flow.note ?? null,
      });
      trackEvent(uid, "tx_created", "bot");

      const [overview, money] = await Promise.all([getBalanceOverview(uid), userMoney(uid)]);
      const text = [
        `${formatSignedAmount(flow.type, flow.amount, flow.currency)} сохранено.`,
        formatBalanceOverview(overview, money.format),
      ].join("\n\n");
      await ctx.answerCallbackQuery({ text: "Сохранено" });
      await ctx
        .editMessageText(text, { reply_markup: undoKeyboard(saved.id), parse_mode: PARSE_MODE })
        .catch(() => {});
      await announceProgress(ctx, uid);
    }),
  );

  bot.callbackQuery(
    /^undo:(\d+)$/,
    safeCallback("undo", async (ctx) => {
      const uid = ctx.from?.id;
      if (!uid) {
        await ctx.answerCallbackQuery();
        return;
      }
      const deleted = await deleteTransactionById(uid, Number(ctx.match[1]));
      if (!deleted) {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: "Нечего отменять — уже отменено", show_alert: true });
        return;
      }
      await ctx.answerCallbackQuery({ text: "Отменено" });
      await ctx
        .editMessageText(`Отменено: ${formatSignedAmount(deleted.type, deleted.amount, deleted.currency)}`, {
          reply_markup: mainKeyboard,
        })
        .catch(() => {});
    }),
  );
}
