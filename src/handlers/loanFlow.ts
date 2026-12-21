// MKB-071: the «дать в долг» wizard — currency → amount → borrower → return date → comment → check.

import { Bot, Context } from "grammy";
import { getBalanceOverview } from "../db";
import { createLoan } from "../db/loans";
import { getUserSettings } from "../db/settings";
import { convertToGel, refreshRatesIfStale } from "../currency";
import { isSupportedCurrency } from "../currencies";
import { userMoney } from "../displayCurrency";
import { flows, loanFlows, reconcileFlows, type LoanFlow } from "../features/common";
import {
  cancelKeyboard,
  lendConfirmKeyboard,
  lendCurrencyKeyboard,
  lendDueKeyboard,
  lendNoteKeyboard,
  loanSavedKeyboard,
  mainKeyboard,
} from "../keyboards";
import { formatBalanceOverview, formatMoney, PARSE_MODE } from "../format";
import { addDaysIso, addMonthIso, formatDay, parseDueDate } from "../loanRules";
import { parseBareAmount, isParseError } from "../parser";
import { zonedTodayIso } from "../timezone";
import { recordIdempotentGuardHit } from "../metrics";
import { safeCallback } from "../middleware/safe";

const DUE_PROMPT = "Когда вернут? Выберите или напишите дату, например 25.12";
const NOTE_PROMPT = "За что? Напишите комментарий — он придёт вместе с напоминанием.";
const STALE = "Сценарий уже завершён или отменён";

function confirmText(flow: LoanFlow): string {
  return [
    "Проверьте долг:",
    `Кому: ${flow.borrower}`,
    `Сумма: ${formatMoney(flow.amount!, flow.currency!)}`,
    `Вернуть до: ${formatDay(flow.dueDate!)}`,
    `Комментарий: ${flow.note ?? "—"}`,
    "",
    "Напомню в этот день с 10:00.",
  ].join("\n");
}

async function today(userId: number): Promise<string> {
  return zonedTodayIso((await getUserSettings(userId)).timezone);
}

/** Called by the single text handler while a loan wizard is open. */
export async function handleLoanText(ctx: Context, uid: number, flow: LoanFlow, text: string): Promise<void> {
  if (flow.stage === "amount") {
    const amount = parseBareAmount(text);
    if (isParseError(amount)) {
      await ctx.reply(amount.error, { reply_markup: cancelKeyboard });
      return;
    }
    flow.amount = amount;
    flow.stage = "borrower";
    await ctx.reply("Кому даёте? Напишите имя.", { reply_markup: cancelKeyboard });
  } else if (flow.stage === "borrower") {
    flow.borrower = text.slice(0, 60);
    flow.stage = "due";
    await ctx.reply(DUE_PROMPT, { reply_markup: lendDueKeyboard });
  } else if (flow.stage === "due") {
    const dueDate = parseDueDate(text, await today(uid));
    if (!dueDate) {
      await ctx.reply("Не понял дату. Пример: 25.12 или 25.12.2027 — не раньше сегодняшней.", {
        reply_markup: lendDueKeyboard,
      });
      return;
    }
    flow.dueDate = dueDate;
    flow.stage = "note";
    await ctx.reply(NOTE_PROMPT, { reply_markup: lendNoteKeyboard });
  } else if (flow.stage === "note") {
    flow.note = text.slice(0, 200);
    flow.stage = "confirm";
    await ctx.reply(confirmText(flow), { reply_markup: lendConfirmKeyboard });
  } else {
    await ctx.reply("Используйте кнопки выше.", { reply_markup: cancelKeyboard });
  }
}

/** The open wizard at `stage`, or null after telling the user the button is out of date. */
async function flowAt(ctx: Context, stage: LoanFlow["stage"]): Promise<LoanFlow | null> {
  const flow = ctx.from ? loanFlows.get(ctx.from.id) : undefined;
  if (flow?.stage === stage) return flow;
  await ctx.answerCallbackQuery({ text: STALE, show_alert: true });
  return null;
}

export function registerLoanFlowHandlers(bot: Bot): void {
  bot.callbackQuery(
    "action:lend",
    safeCallback("action:lend", async (ctx) => {
      flows.delete(ctx.from.id);
      reconcileFlows.delete(ctx.from.id);
      loanFlows.set(ctx.from.id, { stage: "currency" });
      const { displayCurrency } = await getUserSettings(ctx.from.id);
      await ctx.reply("Даём в долг. В какой валюте?", {
        reply_markup: lendCurrencyKeyboard(displayCurrency),
      });
    }),
  );

  bot.callbackQuery(
    /^lend:cur:([A-Z]{3})$/,
    safeCallback("lend:cur", async (ctx) => {
      const flow = await flowAt(ctx, "currency");
      const currency = String(ctx.match[1]);
      if (!flow || !isSupportedCurrency(currency)) return;
      flow.currency = currency;
      flow.stage = "amount";
      await ctx
        .editMessageText(`Сколько даёте, в ${currency}?`, { reply_markup: cancelKeyboard })
        .catch(() => {});
    }),
  );

  bot.callbackQuery(
    /^lend:due:(week|month)$/,
    safeCallback("lend:due", async (ctx) => {
      const flow = await flowAt(ctx, "due");
      if (!flow) return;
      const todayIso = await today(ctx.from.id);
      flow.dueDate = ctx.match[1] === "week" ? addDaysIso(todayIso, 7) : addMonthIso(todayIso);
      flow.stage = "note";
      await ctx.editMessageText(NOTE_PROMPT, { reply_markup: lendNoteKeyboard }).catch(() => {});
    }),
  );

  bot.callbackQuery(
    "lend:nonote",
    safeCallback("lend:nonote", async (ctx) => {
      const flow = await flowAt(ctx, "note");
      if (!flow) return;
      flow.note = null;
      flow.stage = "confirm";
      await ctx.editMessageText(confirmText(flow), { reply_markup: lendConfirmKeyboard }).catch(() => {});
    }),
  );

  bot.callbackQuery(
    "lend:save",
    safeCallback("lend:save", async (ctx) => {
      // Taken out synchronously, before any await, so a double tap can't record two loans.
      const uid = ctx.from.id;
      const flow = loanFlows.get(uid);
      loanFlows.delete(uid);
      if (!flow?.amount || !flow.currency || !flow.borrower || !flow.dueDate) {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: "Нет долга для сохранения", show_alert: true });
        return;
      }
      await refreshRatesIfStale();
      const { exchangeFactor } = await getUserSettings(uid);
      const amountGel = convertToGel(flow.amount, flow.currency, exchangeFactor);
      if (amountGel === null) {
        loanFlows.set(uid, flow);
        await ctx.answerCallbackQuery({
          text: "Курс сейчас недоступен. Нажмите «Сохранить» позже.",
          show_alert: true,
        });
        return;
      }
      const loan = await createLoan(uid, {
        borrower: flow.borrower,
        amount: flow.amount,
        currency: flow.currency,
        amountGel,
        note: flow.note ?? null,
        dueDate: flow.dueDate,
      });
      const [overview, money] = await Promise.all([getBalanceOverview(uid), userMoney(uid)]);
      const text = [
        `Записано: ${formatMoney(flow.amount, flow.currency)} в долг, вернуть до ${formatDay(flow.dueDate)}.`,
        formatBalanceOverview(overview, money.format),
      ].join("\n\n");
      await ctx.answerCallbackQuery({ text: "Сохранено" });
      await ctx
        .editMessageText(text, { reply_markup: loanSavedKeyboard(loan.id), parse_mode: PARSE_MODE })
        .catch(() => ctx.reply(text, { reply_markup: mainKeyboard, parse_mode: PARSE_MODE }));
    }),
  );
}
