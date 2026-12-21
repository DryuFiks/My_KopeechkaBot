import { api } from "@/shared/api/client";

export interface ReconcileOverview {
  /** Расчётный остаток бота, GEL. */
  calculatedGel: number;
  hasUnconverted: boolean;
  last: { differenceGel: number; corrected: boolean; createdAt: string } | null;
}

export interface ReconcileResult {
  differenceGel: number;
  matches: boolean;
  transactionId: number | null;
}

export const fetchReconcile = () => api.get<ReconcileOverview>("/reconcile");
/** `apply: true` — записать разницу обычной операцией; false — только запомнить сверку. */
export const sendReconcile = (actualGel: number, apply: boolean) =>
  api.post<ReconcileResult>("/reconcile", { actualGel, apply });
