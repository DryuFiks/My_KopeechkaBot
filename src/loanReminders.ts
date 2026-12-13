// MKB-071: on the return date, tells the lender (never the borrower) who owes what and for what.
// Setting a return date is the opt-in; «Не напоминать» under the message switches it off.

import { Bot } from "grammy";
import { getRemindableLoans, markLoanReminded } from "./db/loans";
import { loanReminderKeyboard } from "./keyboards";
import { formatLoanReminder, isLoanReminderDue } from "./loanRules";
import { zonedHour, zonedTodayIso } from "./timezone";
import { PARSE_MODE } from "./format";
import { logger } from "./logger";

const CHECK_INTERVAL_MS = 10 * 60 * 1000;

async function checkLoans(bot: Bot): Promise<void> {
  const now = new Date();
  for (const loan of await getRemindableLoans()) {
    const todayIso = zonedTodayIso(loan.timezone, now);
    if (!isLoanReminderDue(loan.remindOn, todayIso, zonedHour(loan.timezone, now))) continue;
    try {
      await bot.api.sendMessage(loan.userId, formatLoanReminder(loan, todayIso), {
        parse_mode: PARSE_MODE,
        reply_markup: loanReminderKeyboard(loan.id),
      });
      // Marked only after a successful send: a failed send is retried on the next check.
      await markLoanReminded(loan.id, loan.remindOn);
    } catch (err) {
      logger.warn(`Loan reminder #${loan.id} not sent: ${(err as Error).message}`);
    }
  }
}

export function startLoanReminders(bot: Bot): void {
  const run = () => {
    checkLoans(bot).catch((err) => logger.error(`loan reminders: ${(err as Error).message}`));
  };
  run();
  setInterval(run, CHECK_INTERVAL_MS);
}
