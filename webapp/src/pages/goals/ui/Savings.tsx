import { fetchCushion } from "@/entities/budget";
import { fetchGoals, GoalCard } from "@/entities/goal";
import { EmergencyFundCalc } from "@/features/emergency-fund-calc";
import { ContributeForm } from "@/features/contribute-goal";
import { AddGoalForm } from "@/features/add-goal";
import { DeleteGoal } from "@/features/delete-goal";
import { formatMain } from "@/shared/lib/money";
import { useAsync } from "@/shared/lib/useAsync";
import { EmptyState, Status } from "@/shared/ui";

/** «Цели → Копить»: подушка безопасности и цели накоплений. */
export function Savings() {
  const state = useAsync(fetchGoals);
  const cushion = useAsync(fetchCushion);
  return (
    <>
      <Status state={cushion}>
        {(c) => <EmergencyFundCalc monthlyExpenses={c.avgMonthlyExpensesGel} savings={c.savingsGel} />}
      </Status>
      <p className="hint">Накопления — сумма ваших целей. Расходы — среднее за последние 90 дней.</p>
      <Status state={state}>
        {(d) => (
          <>
            <p className="hint">
              Свободные деньги в месяц (среднее за 90 дней): <b>{formatMain(d.monthlySavingsGel)}</b>. Прогноз
              для каждой цели считается так, будто все они идут на неё одну.
            </p>
            {d.goals.length === 0 && <EmptyState icon="target" text="Целей пока нет — создайте первую ниже." />}
            {d.goals.map((g) => (
              <GoalCard
                key={g.id}
                goal={g}
                actions={
                  <>
                    <ContributeForm goalId={g.id} onDone={state.reload} />
                    <DeleteGoal goalId={g.id} onDone={state.reload} />
                  </>
                }
              />
            ))}
          </>
        )}
      </Status>
      <AddGoalForm onAdded={state.reload} />
    </>
  );
}
