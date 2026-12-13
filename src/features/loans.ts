// MKB-071: the «Мне должны» list and the buttons of a loan (returned, snooze, mute, delete).

import { Bot, InlineKeyboard } from "grammy";
import { deleteLoan, listOpenLoans, reopenLoan, returnLoan, setLoanReminder } from "../db/loans";
import { getUserSettings } from "../db/settings";
import { confirmActionKeyboard, paginationKeyboard } from "../keyboards";
import { editOrReply } from "../editOrReply";
import { escapeHtml, formatMoney, paginate, renderScreen, PARSE_MODE } from "../format";
import { addDaysIso, formatDay, formatLoanLine, LOAN_SNOOZE_DAYS } from "../loanRules";
import { zonedTodayIso } from "../timezone";
import { recordIdempotentGuardHit } from "../metrics";
import { safeCallback } from "../middleware/safe";

const PAGE_SIZE = 5;
const GONE = "Этот долг уже закрыт или удалён";

async function today(userId: number): Promise<string> {
  return zonedTodayIso((await getUserSettings(userId)).timezone);
}

async function renderLoans(userId: number, page: number) {
  const [loans, todayIso] = await Promise.all([listOpenLoans(userId), today(userId)]);
  const shown = paginate(loans, page, PAGE_SIZE);
  const text = renderScreen({
    title: "Мне должны",
    lines: shown.items.map((l) => formatLoanLine(l, todayIso)),
    emptyText: "Сейчас вам никто не должен. Записать долг — кнопкой «🤝 Дать в долг» в «Финансах».",
  });
  const keyboard = new InlineKeyboard();
  for (const l of shown.items) {
    keyboard
      .text(`✅ Вернул: ${l.borrower.slice(0, 20)}`, `loan:${l.id}:return`)
      .text("🗑", `loandel:${l.id}:ask`)
      .row();
  }
  for (const row of paginationKeyboard("loans:page", shown.page, shown.totalPages, "menu:main")
    .inline_keyboard) {
    keyboard.row(...row);
  }
  return { text, keyboard };
}

const listButton = (): InlineKeyboard => new InlineKeyboard().text("📒 Мне должны", "action:loans");

export function registerLoanHandlers(bot: Bot): void {
  bot.callbackQuery(
    /^(?:action:loans|loans:page:(\d+))$/,
    safeCallback("loans list", async (ctx) => {
      const { text, keyboard } = await renderLoans(ctx.from.id, Number(ctx.match[1] ?? 0));
      await editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });
    }),
  );

  bot.callbackQuery(
    /^loan:(\d+):(return|reopen|snooze|mute)$/,
    safeCallback("loan action", async (ctx) => {
      const uid = ctx.from.id;
      const id = Number(ctx.match[1]);
      const action = ctx.match[2];
      const gone = async () => {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: GONE, show_alert: true });
      };
      const show = (text: string, keyboard: InlineKeyboard) =>
        editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });

      if (action === "return") {
        const loan = await returnLoan(uid, id);
        if (!loan) return gone();
        await show(
          `✅ Долг закрыт: ${escapeHtml(loan.borrower)}, ${formatMoney(loan.amount, loan.currency)} снова в остатке.`,
          new InlineKeyboard().text("↩️ Отменить", `loan:${id}:reopen`).text("📒 Мне должны", "action:loans"),
        );
      } else if (action === "reopen") {
        if (!(await reopenLoan(uid, id, await today(uid)))) return gone();
        await show("↩️ Долг снова открыт.", listButton());
      } else {
        const remindOn = action === "snooze" ? addDaysIso(await today(uid), LOAN_SNOOZE_DAYS) : null;
        if (!(await setLoanReminder(uid, id, remindOn))) return gone();
        await show(
          remindOn ? `⏰ Напомню ${formatDay(remindOn)}.` : "🔕 Про этот долг больше не напоминаю.",
          new InlineKeyboard().text("✅ Вернул", `loan:${id}:return`).text("📒 Мне должны", "action:loans"),
        );
      }
    }),
  );

  bot.callbackQuery(
    /^loandel:(\d+):(ask|yes|no)$/,
    safeCallback("loan delete", async (ctx) => {
      const uid = ctx.from.id;
      const id = Number(ctx.match[1]);
      const answer = ctx.match[2];
      if (answer === "ask") {
        await editOrReply(ctx, "Удалить запись о долге? Остаток станет таким, будто денег не давали.", {
          reply_markup: confirmActionKeyboard(`loandel:${id}:yes`, `loandel:${id}:no`),
        });
        return;
      }
      if (answer === "yes" && !(await deleteLoan(uid, id))) {
        recordIdempotentGuardHit();
        await ctx.answerCallbackQuery({ text: GONE, show_alert: true });
        return;
      }
      const { text, keyboard } = await renderLoans(uid, 0);
      await editOrReply(ctx, text, { reply_markup: keyboard, parse_mode: PARSE_MODE });
    }),
  );
}
