import { useState } from "react";
import { fetchReconcile, sendReconcile } from "@/entities/reconcile";
import { CollapsibleCard, Hint, Status } from "@/shared/ui";
import { formatMain, mainSign, toGel } from "@/shared/lib/money";
import { parseAmount, useAction } from "@/shared/lib/useAction";
import { useAsync } from "@/shared/lib/useAsync";

/** Сверка с учётом порога бота: меньше копейки — «сходится». */
const MATCH_EPSILON = 0.01;

/** «Сверка баланса» (MKB-074): реальный остаток → разница → запись обычной операцией. */
export function ReconcileBalance() {
  const overview = useAsync(fetchReconcile);
  const [value, setValue] = useState("");
  const [done, setDone] = useState<string>();
  const { error, busy, run } = useAction(() => {
    setValue("");
    overview.reload();
  });

  return (
    <CollapsibleCard title="Сверка баланса">
      <Hint>
        Если сумма в приложении не совпадает с тем, что на счетах (комиссии, разница курса), введите реальный
        остаток. Разницу можно записать одной операцией.
      </Hint>
      <Status state={overview}>
        {(o) => {
          const actual = parseAmount(value);
          const actualGel = Number.isFinite(actual) ? toGel(actual) : null;
          const diff =
            actualGel === null ? null : Math.round((actualGel - o.calculatedGel) * 10_000) / 10_000;
          const matches = diff !== null && Math.abs(diff) < MATCH_EPSILON;
          const submit = (apply: boolean) => {
            if (actualGel === null) return;
            void run(async () => {
              const res = await sendReconcile(actualGel, apply);
              setDone(
                res.matches
                  ? "Всё сходится."
                  : res.transactionId
                    ? "Разница записана операцией."
                    : "Сверка сохранена, баланс не менялся.",
              );
            });
          };
          return (
            <>
              <div className="row">
                <span>В приложении</span>
                <b>{formatMain(o.calculatedGel)}</b>
              </div>
              <Hint>
                Деньги, которые вы дали в долг, уже вычтены. Вводите то, что реально на счетах и на руках.
              </Hint>
              {o.hasUnconverted && (
                <Hint>
                  Есть операции в валюте без курса: они не входят в остаток, разница может быть неточной.
                </Hint>
              )}
              {o.last && (
                <Hint>
                  Прошлая сверка: {new Date(o.last.createdAt).toLocaleDateString("ru-RU")}, разница{" "}
                  {formatMain(o.last.differenceGel)}.
                </Hint>
              )}
              <form
                className="form"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(true);
                }}
              >
                <input
                  aria-label={`Реальный остаток, ${mainSign()}`}
                  placeholder={`Реально на счетах, ${mainSign()}`}
                  inputMode="decimal"
                  value={value}
                  onChange={(e) => {
                    setValue(e.target.value);
                    setDone(undefined);
                  }}
                />
                {diff !== null && (
                  <p className="hint" role="status">
                    {matches
                      ? "Сходится."
                      : diff < 0
                        ? `В приложении больше на ${formatMain(-diff)}: запишется как расход «Комиссии и потери».`
                        : `На деле больше на ${formatMain(diff)}: запишется как доход «Прочее» и попадёт в доходы месяца.`}
                  </p>
                )}
                {diff !== null && !matches && (
                  <button type="submit" disabled={busy}>
                    Записать разницу
                  </button>
                )}
                <button
                  type="button"
                  className="chip chip--soft"
                  disabled={busy || diff === null}
                  onClick={() => submit(false)}
                >
                  Только запомнить
                </button>
              </form>
              {done && (
                <p className="hint" role="status">
                  {done}
                </p>
              )}
              {error && (
                <p className="hint" role="alert">
                  {error}
                </p>
              )}
            </>
          );
        }}
      </Status>
    </CollapsibleCard>
  );
}
