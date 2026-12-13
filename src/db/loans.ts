// Money the user lent to others (MKB-071). Never a transaction: an open loan only lowers the balance.

import { pool } from "../db";
import { roundGel, type SupportedCurrency } from "../currencies";
import type { MonthLoanFlow } from "../historyMonths";

export interface Loan {
  id: number;
  borrower: string;
  amount: number;
  currency: SupportedCurrency;
  amountGel: number;
  note: string | null;
  /** "YYYY-MM-DD"; read as text so the server's timezone can't shift the day. */
  dueDate: string;
}

interface LoanRow {
  id: number;
  borrower: string;
  amount: string;
  currency: SupportedCurrency;
  amount_gel: string;
  note: string | null;
  due_date: string;
}

const COLUMNS = "id, borrower, amount, currency, amount_gel, note, due_date::text AS due_date";

function toLoan(r: LoanRow): Loan {
  return {
    id: r.id,
    borrower: r.borrower,
    amount: Number(r.amount),
    currency: r.currency,
    amountGel: Number(r.amount_gel),
    note: r.note,
    dueDate: r.due_date,
  };
}

export async function createLoan(userId: number, loan: Omit<Loan, "id">): Promise<Loan> {
  const res = await pool.query<LoanRow>(
    `INSERT INTO loans(user_id,borrower,amount,currency,amount_gel,note,due_date,remind_on)
     VALUES($1,$2,$3,$4,$5,$6,$7::date,$7::date) RETURNING ${COLUMNS}`,
    [userId, loan.borrower, loan.amount, loan.currency, loan.amountGel, loan.note, loan.dueDate],
  );
  return toLoan(res.rows[0]);
}

/** Not yet returned, the soonest (and so the overdue ones) first. */
export async function listOpenLoans(userId: number): Promise<Loan[]> {
  const res = await pool.query<LoanRow>(
    `SELECT ${COLUMNS} FROM loans WHERE user_id=$1 AND returned_at IS NULL ORDER BY due_date, id`,
    [userId],
  );
  return res.rows.map(toLoan);
}

/** null when it's not this user's or already returned — not an error. */
export async function returnLoan(userId: number, id: number): Promise<Loan | null> {
  const res = await pool.query<LoanRow>(
    `UPDATE loans SET returned_at = NOW(), remind_on = NULL
     WHERE id=$1 AND user_id=$2 AND returned_at IS NULL RETURNING ${COLUMNS}`,
    [id, userId],
  );
  return res.rows[0] ? toLoan(res.rows[0]) : null;
}

/** Undoes «Вернул»; the reminder comes back only while the due date is still ahead of `todayIso`. */
export async function reopenLoan(userId: number, id: number, todayIso: string): Promise<boolean> {
  const res = await pool.query(
    `UPDATE loans SET returned_at = NULL, remind_on = CASE WHEN due_date > $3::date THEN due_date END
     WHERE id=$1 AND user_id=$2 AND returned_at IS NOT NULL`,
    [id, userId, todayIso],
  );
  return (res.rowCount ?? 0) > 0;
}

/** For a mistaken entry: as if the money was never lent. */
export async function deleteLoan(userId: number, id: number): Promise<boolean> {
  const res = await pool.query("DELETE FROM loans WHERE id=$1 AND user_id=$2", [id, userId]);
  return (res.rowCount ?? 0) > 0;
}

/** Snooze (a date) or mute (null) the reminder of an open loan. */
export async function setLoanReminder(userId: number, id: number, remindOn: string | null): Promise<boolean> {
  const res = await pool.query(
    "UPDATE loans SET remind_on = $3::date WHERE id=$1 AND user_id=$2 AND returned_at IS NULL",
    [id, userId, remindOn],
  );
  return (res.rowCount ?? 0) > 0;
}

export interface RemindableLoan extends Loan {
  userId: number;
  timezone: string;
  remindOn: string;
}

/** Scheduler-only, across users (like getRemindablePayments): each is told only about their own loan. */
export async function getRemindableLoans(): Promise<RemindableLoan[]> {
  const res = await pool.query<LoanRow & { user_id: string; timezone: string; remind_on: string }>(
    `SELECT l.id, l.borrower, l.amount, l.currency, l.amount_gel, l.note, l.due_date::text AS due_date,
            l.user_id, l.remind_on::text AS remind_on, COALESCE(s.timezone, 'Asia/Tbilisi') AS timezone
     FROM loans l
     LEFT JOIN user_settings s ON s.user_id = l.user_id
     WHERE l.remind_on IS NOT NULL AND l.returned_at IS NULL`,
  );
  return res.rows.map((r) => ({
    ...toLoan(r),
    userId: Number(r.user_id),
    timezone: r.timezone,
    remindOn: r.remind_on,
  }));
}

/** Matches the date that was sent, so a snooze tapped meanwhile is not wiped. */
export async function markLoanReminded(id: number, remindOn: string): Promise<void> {
  await pool.query("UPDATE loans SET remind_on = NULL WHERE id=$1 AND remind_on = $2::date", [id, remindOn]);
}

/** GEL still with other people — now, or as of the instant `before`. */
export async function getLoansOutstanding(userId: number, before?: Date): Promise<number> {
  const res = await pool.query<{ total: string }>(
    `SELECT COALESCE(SUM(amount_gel), 0) AS total FROM loans
     WHERE user_id = $1 AND (returned_at IS NULL OR returned_at >= $2) AND ($2::timestamptz IS NULL OR created_at < $2)`,
    [userId, before ?? null],
  );
  return roundGel(parseFloat(res.rows[0].total));
}

/** Lent and returned within [from, to). */
export async function getLoanFlows(
  userId: number,
  from: Date,
  to: Date,
): Promise<{ lentGel: number; returnedGel: number }> {
  const res = await pool.query<{ lent: string; returned: string }>(
    `SELECT COALESCE(SUM(amount_gel) FILTER (WHERE created_at >= $2 AND created_at < $3), 0) AS lent,
            COALESCE(SUM(amount_gel) FILTER (WHERE returned_at >= $2 AND returned_at < $3), 0) AS returned
     FROM loans WHERE user_id = $1`,
    [userId, from, to],
  );
  return { lentGel: parseFloat(res.rows[0].lent), returnedGel: parseFloat(res.rows[0].returned) };
}

/** Lent and returned per calendar month of the user's timezone, for the running balance in the history. */
export async function getMonthlyLoanFlows(userId: number, timeZone: string): Promise<MonthLoanFlow[]> {
  const res = await pool.query<{ month: string; lent: string; returned: string }>(
    `SELECT to_char(at AT TIME ZONE $2, 'YYYY-MM') AS month, SUM(lent) AS lent, SUM(returned) AS returned
     FROM (
       SELECT created_at AS at, amount_gel AS lent, 0 AS returned FROM loans WHERE user_id = $1
       UNION ALL
       SELECT returned_at, 0, amount_gel FROM loans WHERE user_id = $1 AND returned_at IS NOT NULL
     ) flows
     GROUP BY 1`,
    [userId, timeZone],
  );
  return res.rows.map((r) => ({
    month: r.month,
    lentGel: parseFloat(r.lent),
    returnedGel: parseFloat(r.returned),
  }));
}
