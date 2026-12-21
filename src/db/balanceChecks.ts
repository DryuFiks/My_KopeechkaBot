// MKB-073: журнал сверок баланса и запись корректировки обычной операцией.

import { pool } from "../db";
import { RECON_NOTE, RECON_SOURCE, type Adjustment } from "../reconcileRules";

export interface BalanceCheckInput {
  actualGel: number;
  calculatedGel: number;
  differenceGel: number;
  /** Корректировка и её категория; null — только запомнить сверку. */
  adjustment: (Adjustment & { category: string }) | null;
}

export interface LastBalanceCheck {
  id: number;
  differenceGel: number;
  transactionId: number | null;
  createdAt: Date;
}

/** Корректировка и строка журнала пишутся в одной транзакции БД: либо обе, либо ни одной. */
export async function saveBalanceCheck(
  userId: number,
  input: BalanceCheckInput,
): Promise<{ checkId: number; transactionId: number | null }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let transactionId: number | null = null;
    const adj = input.adjustment;
    if (adj) {
      const tx = await client.query<{ id: number }>(
        `INSERT INTO transactions (user_id, type, amount, currency, amount_gel, category, note, source)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [userId, adj.type, adj.amount, adj.currency, adj.amountGel, adj.category, RECON_NOTE, RECON_SOURCE],
      );
      transactionId = tx.rows[0].id;
    }
    const check = await client.query<{ id: number }>(
      `INSERT INTO balance_checks (user_id, actual_gel, calculated_gel, difference_gel, transaction_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [userId, input.actualGel, input.calculatedGel, input.differenceGel, transactionId],
    );
    await client.query("COMMIT");
    return { checkId: check.rows[0].id, transactionId };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export async function getLastBalanceCheck(userId: number): Promise<LastBalanceCheck | null> {
  const res = await pool.query<{
    id: number;
    difference_gel: string;
    transaction_id: number | null;
    created_at: Date;
  }>(
    `SELECT id, difference_gel, transaction_id, created_at FROM balance_checks
     WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`,
    [userId],
  );
  const r = res.rows[0];
  return r
    ? {
        id: r.id,
        differenceGel: Number(r.difference_gel),
        transactionId: r.transaction_id,
        createdAt: r.created_at,
      }
    : null;
}
