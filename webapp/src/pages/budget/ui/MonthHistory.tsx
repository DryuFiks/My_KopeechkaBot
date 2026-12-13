import { useState } from "react";
import {
  fetchHistory,
  fetchHistoryMonth,
  pickMonth,
  type HistoryMonth,
  type HistoryMonthDetail,
} from "@/entities/history";
import { BarChart, Card, DonutChart, donutColor, EmptyState, Status } from "@/shared/ui";
import { MonthTransactions } from "./MonthTransactions";
import { monthLabel } from "@/shared/lib/date";
import { formatMain, percent } from "@/shared/lib/money";
import { useAsync } from "@/shared/lib/useAsync";

function Delta({ now, before }: { now: number; before: number | undefined }) {
  if (before === undefined) return null;
  const diff = now - before;
  if (Math.abs(diff) < 0.005) return null;
  return (
    <span className={`spend-delta${diff > 0 ? " bad" : ""}`} title="К прошлому месяцу">
      {diff > 0 ? "↑" : "↓"} {formatMain(Math.abs(diff))}
    </span>
  );
}

/** Доход, расход и их разница за месяц (MKB-070), затем остаток. */
function MonthSummary({ d }: { d: HistoryMonthDetail }) {
  const net = Math.round((d.incomeGel - d.expenseGel) * 100) / 100;
  return (
    <div className="month-summary">
      <span>Доход</span>
      <b>{formatMain(d.incomeGel)}</b>
      <span>Расход</span>
      <b>{formatMain(d.expenseGel)}</b>
      <span>Итог месяца</span>
      <b className={net < 0 ? "bad" : undefined}>
        {net > 0 ? "+" : ""}
        {formatMain(net)}
      </b>
      <span>Остаток с прошлых</span>
      <b>{formatMain(d.openingGel)}</b>
      {d.lentGel > 0 && (
        <>
          <span>Дано в долг</span>
          <b>{formatMain(d.lentGel)}</b>
        </>
      )}
      {d.returnedGel > 0 && (
        <>
          <span>Вернули</span>
          <b>{formatMain(d.returnedGel)}</b>
        </>
      )}
      <span>Остаток на конец</span>
      <b className={d.closingGel < 0 ? "bad" : undefined}>{formatMain(d.closingGel)}</b>
    </div>
  );
}

function MonthView({ month, previous }: { month: string; previous?: HistoryMonth }) {
  const state = useAsync(() => fetchHistoryMonth(month));
  const [view, setView] = useState<"donut" | "days">("donut");
  return (
    <Status state={state}>
      {(d) => (
        <>
          <div className="spend-total">
            <b>{formatMain(d.expenseGel)}</b>
            <Delta now={d.expenseGel} before={previous?.expenseGel} />
          </div>
          <p className="hint">Траты</p>
          {d.expenseGel > 0 && (
            <div className="segmented" role="group" aria-label="Вид диаграммы">
              <button className={view === "donut" ? "is-active" : ""} onClick={() => setView("donut")}>
                Категории
              </button>
              <button className={view === "days" ? "is-active" : ""} onClick={() => setView("days")}>
                По дням
              </button>
            </div>
          )}
          {d.expenseGel > 0 && view === "donut" && (
            <DonutChart
              values={d.categories.map((c) => c.amountGel)}
              label={`Расходы по категориям: ${monthLabel(month)}`}
              caption={monthLabel(month).split(" ")[0]}
            />
          )}
          {d.expenseGel > 0 && view === "days" && (
            <BarChart
              values={d.daily}
              total={d.daysInMonth}
              label={`Расходы по дням: ${monthLabel(month)}`}
            />
          )}
          <Card title="Категории">
            {d.categories.length === 0 && <p className="hint">Расходов за месяц нет.</p>}
            {d.categories.map((c, i) => (
              <div key={c.category ?? "none"} className="row">
                <span>
                  <span className="cat-dot" style={{ background: donutColor(i) }} />
                  {c.category ?? "Без категории"} <small>{percent(c.amountGel, d.expenseGel)}%</small>
                </span>
                <b>{formatMain(c.amountGel)}</b>
              </div>
            ))}
          </Card>
          <Card title="Итоги месяца">
            <MonthSummary d={d} />
          </Card>
          <MonthTransactions month={month} onChanged={state.reload} />
        </>
      )}
    </Status>
  );
}

/** «Бюджет → Траты»: месяцы чипами, траты кольцом или по дням, категории и операции. */
export function MonthHistory() {
  const state = useAsync(fetchHistory);
  const [picked, setPicked] = useState<string>();
  return (
    <>
      <Status state={state}>
        {({ months }) => {
          const { selected, previous } = pickMonth(months, picked);
          if (!selected)
            return <EmptyState icon="chart" text="Операций пока нет. Записанные траты появятся здесь по месяцам." />;
          return (
            <>
              <div className="month-chips" role="group" aria-label="Месяц">
                {months.map((m) => (
                  <button
                    key={m.month}
                    className={`chip${m.month === selected.month ? " is-active" : ""}`}
                    onClick={() => setPicked(m.month)}
                  >
                    {monthLabel(m.month)}
                  </button>
                ))}
              </div>
              <MonthView key={selected.month} month={selected.month} previous={previous} />
            </>
          );
        }}
      </Status>
    </>
  );
}
