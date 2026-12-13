import { addMonths, toDateString } from "@/shared/lib/date";

export interface LoanDraft {
  borrower: string;
  dueDate: string;
}

/** Поля, которые есть только у долга: кому и когда вернут (MKB-072). */
export function LoanDetails({ value, onChange }: { value: LoanDraft; onChange: (v: LoanDraft) => void }) {
  const now = new Date();
  const week = toDateString(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const month = toDateString(addMonths(now, 1));
  const chips = [
    { date: week, label: "Через неделю" },
    { date: month, label: "Через месяц" },
  ];
  return (
    <div className="loan-details">
      <div className="form">
        <input
          aria-label="Кому даёте в долг"
          placeholder="Кому"
          maxLength={60}
          value={value.borrower}
          onChange={(e) => onChange({ ...value, borrower: e.target.value })}
        />
      </div>
      <div className="month-chips" role="group" aria-label="Когда вернут">
        {chips.map((c) => (
          <button
            key={c.label}
            className={`chip${value.dueDate === c.date ? " is-active" : ""}`}
            aria-pressed={value.dueDate === c.date}
            onClick={() => onChange({ ...value, dueDate: c.date })}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="form">
        <input
          type="date"
          aria-label="Дата возврата"
          min={toDateString(now)}
          value={value.dueDate}
          onChange={(e) => onChange({ ...value, dueDate: e.target.value })}
        />
      </div>
    </div>
  );
}
