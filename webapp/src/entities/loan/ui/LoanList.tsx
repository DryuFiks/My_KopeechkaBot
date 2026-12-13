import { Card, EmptyState, Icon } from "@/shared/ui";
import { formatMoney } from "@/shared/lib/money";
import type { Loan } from "../model/api";

const day = (iso: string) => iso.split("-").reverse().join(".");

/** Кто должен вам: «Вернул» закрывает долг, крестик удаляет ошибочную запись. */
export function LoanList({
  loans,
  today,
  onReturn,
  onDelete,
}: {
  loans: Loan[];
  today: string;
  onReturn: (loan: Loan) => void;
  onDelete: (loan: Loan) => void;
}) {
  return (
    <Card title="Мне должны">
      {loans.length === 0 && <EmptyState icon="card" text="Сейчас вам никто не должен." />}
      {loans.map((l) => (
        <div key={l.id} className="row-block">
          <div className="row">
            <span>
              {l.borrower} <small>до {day(l.dueDate)}</small>
              {l.dueDate < today && <small className="bad"> · просрочено</small>}
            </span>
            <span>
              <b>{formatMoney(l.amount, l.currency)}</b>{" "}
              <button className="link" aria-label={`Удалить долг: ${l.borrower}`} onClick={() => onDelete(l)}>
                <Icon name="close" size={18} />
              </button>
            </span>
          </div>
          {l.note && <p className="hint">{l.note}</p>}
          <button className="chip chip--soft" onClick={() => onReturn(l)}>
            <Icon name="check" size={16} /> Вернул
          </button>
        </div>
      ))}
    </Card>
  );
}
