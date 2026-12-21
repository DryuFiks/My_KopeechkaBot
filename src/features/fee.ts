import { Bot } from "grammy";
import { getBalanceOverview, insertTransaction } from "../db";
import { getUserSettings } from "../db/settings";
import { trackEvent } from "../db/events";
import { convertToGel, refreshRatesIfStale } from "../currency";
import { userMoney } from "../displayCurrency";
import { editOrReply } from "../editOrReply";
import { FEE_CATEGORY, FEE_USAGE, parseFee } from "../feeRules";
import { formatBalanceOverview, formatSignedAmount } from "../format";
import { mainKeyboard, undoKeyboard } from "../keyboards";
import { safe, safeCallback } from "../middleware/safe";

/** MKB-075: комиссия за перевод одной командой. */
export function registerFeeHandlers(bot: Bot): void {
  bot.callbackQuery(
    "action:fee",
    safeCallback("action:fee", async (ctx) => {
      await editOrReply(ctx, FEE_USAGE, { reply_markup: mainKeyboard });
    }),
  );

  bot.command(
    "fee",
    safe("/fee", async (ctx) => {
      const uid = ctx.from?.id;
      if (!uid) return;
      const { displayCurrency, exchangeFactor } = await getUserSettings(uid);
      const fee = parseFee(String(ctx.match ?? ""), displayCurrency);
      if ("error" in fee) {
        await ctx.reply(fee.error, { reply_markup: mainKeyboard });
        return;
      }
      await refreshRatesIfStale();
      const saved = await insertTransaction({
        userId: uid,
        type: "expense",
        amount: fee.amount,
        currency: fee.currency,
        amountGel: convertToGel(fee.amount, fee.currency, exchangeFactor),
        category: FEE_CATEGORY,
        note: fee.note,
      });
      trackEvent(uid, "tx_created", "bot");
      const [overview, money] = await Promise.all([getBalanceOverview(uid), userMoney(uid)]);
      await ctx.reply(
        [
          `${formatSignedAmount("expense", fee.amount, fee.currency)} — комиссия записана.`,
          formatBalanceOverview(overview, money.format),
        ].join("\n\n"),
        { reply_markup: undoKeyboard(saved.id) },
      );
    }),
  );
}
