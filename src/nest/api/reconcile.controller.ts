import { BadRequestException, Body, Controller, Get, Post, UseGuards } from "@nestjs/common";
import { getBalanceOverview } from "../../db";
import { getLastBalanceCheck, saveBalanceCheck } from "../../db/balanceChecks";
import { refreshRatesIfStale } from "../../currency";
import { getUserSettings } from "../../db/settings";
import { moneyFor } from "../../displayCurrency";
import { roundGel } from "../../currencies";
import { buildAdjustment, computeDifference, defaultCategory } from "../../reconcileRules";
import type { WebAppUser } from "../../telegramAuth";
import { TelegramAuthGuard, WebUser } from "./auth.guard";
import { name } from "./validation";

const MAX_ABS_GEL = 1e9;

/** MKB-074: «Сверка баланса» в приложении — те же правила и тот же журнал, что в чате. */
@Controller("api/reconcile")
@UseGuards(TelegramAuthGuard)
export class ReconcileController {
  /** Расчётный остаток бота (в GEL) и последняя сверка. */
  @Get()
  async overview(@WebUser() user: WebAppUser) {
    const [overview, last] = await Promise.all([getBalanceOverview(user.id), getLastBalanceCheck(user.id)]);
    return {
      calculatedGel: overview.totalGel,
      hasUnconverted: overview.unconvertedByCurrency.length > 0,
      last: last && {
        differenceGel: last.differenceGel,
        corrected: last.transactionId !== null,
        createdAt: last.createdAt.toISOString(),
      },
    };
  }

  /**
   * Фактический остаток (GEL, может быть 0 или отрицательным). Расчётный остаток сервер берёт сам:
   * сумма от клиента к корректировке не применяется. `apply: false` — только запомнить сверку.
   */
  @Post()
  async check(@WebUser() user: WebAppUser, @Body() body: Record<string, unknown>) {
    const actual = Number(body.actualGel);
    if (
      body.actualGel === null ||
      body.actualGel === "" ||
      !Number.isFinite(actual) ||
      Math.abs(actual) > MAX_ABS_GEL
    ) {
      throw new BadRequestException("invalid amount");
    }
    const actualGel = roundGel(actual);
    const category = body.category === undefined || body.category === null ? null : name(body.category, 50);

    await refreshRatesIfStale();
    const [overview, settings] = await Promise.all([getBalanceOverview(user.id), getUserSettings(user.id)]);
    const diff = computeDifference(overview.totalGel, actualGel);
    const raw = body.apply === true ? buildAdjustment(diff, moneyFor(settings)) : null;
    const adjustment = raw ? { ...raw, category: category ?? defaultCategory(raw.type) } : null;
    const { transactionId } = await saveBalanceCheck(user.id, {
      actualGel,
      calculatedGel: overview.totalGel,
      differenceGel: diff.differenceGel,
      adjustment,
    });
    return { differenceGel: diff.differenceGel, matches: diff.matches, transactionId };
  }
}
