import { useEffect, useState } from "react";
import { applyBudget } from "@/entities/plan";
import type { CategoryLimit, PlanSummary } from "@/entities/plan";
import { Hint } from "@/shared/ui";
import { formatMoney, fromGel, mainCurrency, toGel } from "@/shared/lib/money";
import { parseAmount, useAction } from "@/shared/lib/useAction";

/** Шаг 7: лимиты на повседневные траты — стартовая точка, которую можно править. */
export function BudgetTemplatesStep({
  summary,
  registerApply,
}: {
  summary: PlanSummary;
  /** Лимиты, которые не нажали «Применить», применятся при «Готово» — иначе они молча терялись. */
  registerApply?: (apply: (() => Promise<unknown>) | null) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(summary.categoryLimits.map((l) => [l.category, String(fromGel(l.limitGel))])),
  );
  const [applied, setApplied] = useState(false);
  const { error, busy, run } = useAction();

  const collect = (): CategoryLimit[] =>
    summary.categoryLimits
      .map((l) => ({ category: l.category, limitGel: toGel(parseAmount(values[l.category] ?? "")) }))
      .filter((l) => l.limitGel > 0);

  useEffect(() => {
    if (!registerApply || summary.categoryLimits.length === 0) return;
    registerApply(() => {
      const limits = collect();
      return applied || limits.length === 0 ? Promise.resolve() : applyBudget(limits);
    });
    return () => registerApply(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, applied, summary]);

  if (summary.categoryLimits.length === 0) {
    return (
      <Hint>
        Свободных денег на месяц пока нет, поэтому лимиты предложить нечем. Их можно задать позже на вкладке
        «Бюджет».
      </Hint>
    );
  }

  async function apply() {
    if (await run(() => applyBudget(collect()))) setApplied(true);
  }

  return (
    <>
      <Hint example="20% свободных денег откладываем, на остальное — по категориям (еда, транспорт…)">
        Это лишь отправная точка, не правило. Поправьте суммы под себя и нажмите «Применить» — лимиты появятся
        во вкладке «Бюджет» на этот месяц.
      </Hint>
      {summary.categoryLimits.map((l) => (
        <div key={l.category} className="row">
          <label htmlFor={`limit-${l.category}`}>{l.category}</label>
          <input
            id={`limit-${l.category}`}
            className="inline-input"
            inputMode="decimal"
            value={values[l.category] ?? ""}
            onChange={(e) => {
              setApplied(false);
              setValues({ ...values, [l.category]: e.target.value });
            }}
          />
        </div>
      ))}
      <button className="primary" onClick={apply} disabled={busy}>
        {applied ? "Применено ✓ (можно изменить и применить снова)" : "Применить лимиты"}
      </button>
      <p className="hint">
        Суммы — в вашей основной валюте. Всего:{" "}
        {formatMoney(Object.values(values).reduce((s, v) => s + (parseAmount(v) || 0), 0), mainCurrency())}
      </p>
      {error && (
        <p className="hint" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
