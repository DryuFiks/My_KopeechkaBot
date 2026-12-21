// MKB-075: ежемесячное напоминание «сверьте баланс». Чистое правило без БД; выключено по умолчанию.

const REMIND_HOUR = 10;
/** Напоминаем в первые дни месяца: если в 1-е число бот был недоступен, оно придёт позже. */
const LAST_REMIND_DAY = 3;
const INACTIVE_AFTER_DAYS = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

export function isReconcileDue(p: {
  enabled: boolean;
  /** День месяца у пользователя. */
  dayOfMonth: number;
  localHour: number;
  /** "YYYY-MM-DD" сегодня у пользователя. */
  todayIso: string;
  lastSentIso: string | null;
  lastActiveAt: Date | null;
  now: Date;
}): boolean {
  if (!p.enabled || p.dayOfMonth > LAST_REMIND_DAY || p.localHour < REMIND_HOUR) return false;
  if (p.lastSentIso !== null && p.lastSentIso.slice(0, 7) === p.todayIso.slice(0, 7)) return false;
  return !!p.lastActiveAt && p.now.getTime() - p.lastActiveAt.getTime() <= INACTIVE_AFTER_DAYS * DAY_MS;
}

export const RECONCILE_REMINDER_TEXT =
  "⚖️ Начало месяца — удобно сверить баланс: совпадает ли остаток в боте с тем, что на счетах?";
