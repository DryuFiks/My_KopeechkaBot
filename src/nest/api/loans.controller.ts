import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import { convertToGel, refreshRatesIfStale } from "../../currency";
import { createLoan, deleteLoan, listOpenLoans, returnLoan } from "../../db/loans";
import { getUserSettings } from "../../db/settings";
import { isDueDate } from "../../loanRules";
import { zonedTodayIso } from "../../timezone";
import type { WebAppUser } from "../../telegramAuth";
import { TelegramAuthGuard, WebUser } from "./auth.guard";
import { currency, money, name } from "./validation";

const NOTE_MAX = 200;

/** MKB-072: money lent to others — the same rows the chat works with. */
@Controller("api/loans")
@UseGuards(TelegramAuthGuard)
export class LoansController {
  /** `today` is the user's local date, so the app marks overdue loans the same way the bot does. */
  @Get()
  async list(@WebUser() user: WebAppUser) {
    const [items, { timezone }] = await Promise.all([listOpenLoans(user.id), getUserSettings(user.id)]);
    return { today: zonedTodayIso(timezone), items };
  }

  @Post()
  async create(@WebUser() user: WebAppUser, @Body() body: Record<string, unknown>) {
    const borrower = name(body.borrower);
    const amount = money(body.amount, { allowZero: false });
    const code = currency(body.currency);
    const note = typeof body.note === "string" ? body.note.trim().slice(0, NOTE_MAX) : "";
    const { timezone, exchangeFactor } = await getUserSettings(user.id);
    const dueDate = typeof body.dueDate === "string" ? body.dueDate : "";
    if (amount <= 0 || !isDueDate(dueDate, zonedTodayIso(timezone))) {
      throw new BadRequestException("invalid loan");
    }
    await refreshRatesIfStale();
    const amountGel = convertToGel(amount, code, exchangeFactor);
    if (amountGel === null) throw new ServiceUnavailableException("rate unavailable");
    return createLoan(user.id, {
      borrower,
      amount,
      currency: code,
      amountGel,
      note: note || null,
      dueDate,
    });
  }

  @Post(":id/return")
  async markReturned(@WebUser() user: WebAppUser, @Param("id", ParseIntPipe) id: number) {
    return { returned: (await returnLoan(user.id, id)) !== null };
  }

  @Delete(":id")
  async remove(@WebUser() user: WebAppUser, @Param("id", ParseIntPipe) id: number) {
    return { deleted: await deleteLoan(user.id, id) };
  }
}
