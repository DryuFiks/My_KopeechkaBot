import { deleteLoan, fetchLoans, LoanList, returnLoan, type Loan } from "@/entities/loan";
import type { QuickAddPreset } from "@/features/quick-add";
import { useAction } from "@/shared/lib/useAction";
import { useAsync } from "@/shared/lib/useAsync";
import { Icon, Status } from "@/shared/ui";

/** «Цели → Долги → Мне должны» (MKB-072). */
export function Loans({ quickAdd }: { quickAdd: (preset: QuickAddPreset) => void }) {
  const loans = useAsync(fetchLoans);
  const action = useAction();

  // Оба действия нельзя отменить из приложения, поэтому спрашиваем.
  const confirmed = (question: string, run: () => Promise<unknown>) => {
    if (!window.confirm(question)) return;
    void action.run(async () => {
      await run();
      loans.reload();
    });
  };

  return (
    <>
      <Status state={loans}>
        {({ items, today }) => (
          <LoanList
            loans={items}
            today={today}
            onReturn={(l: Loan) => confirmed(`${l.borrower} вернул долг?`, () => returnLoan(l.id))}
            onDelete={(l: Loan) =>
              confirmed(`Удалить запись о долге (${l.borrower})?`, () => deleteLoan(l.id))
            }
          />
        )}
      </Status>
      {action.error && (
        <p className="hint" role="alert">
          {action.error}
        </p>
      )}
      <button className="primary wide" onClick={() => quickAdd({ type: "loan" })}>
        <Icon name="plus" /> Дать в долг
      </button>
    </>
  );
}
