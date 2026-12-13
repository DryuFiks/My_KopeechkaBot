import { api } from "@/shared/api/client";
import type { Currency } from "@/shared/lib/money";

export interface Loan {
  id: number;
  borrower: string;
  amount: number;
  currency: Currency;
  note: string | null;
  /** «YYYY-MM-DD». */
  dueDate: string;
}

export type NewLoan = Omit<Loan, "id">;

export const fetchLoans = () => api.get<{ today: string; items: Loan[] }>("/loans");
export const createLoan = (loan: NewLoan) => api.post<Loan>("/loans", loan);
export const returnLoan = (id: number) => api.post<{ returned: boolean }>(`/loans/${id}/return`, {});
export const deleteLoan = (id: number) => api.delete<{ deleted: boolean }>(`/loans/${id}`);
