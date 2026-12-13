import { useState } from "react";
import type { QuickAddPreset } from "@/features/quick-add";
import { Segmented } from "@/shared/ui";
import { Debts } from "./ui/Debts";
import { Loans } from "./ui/Loans";
import { Savings } from "./ui/Savings";

type View = "save" | "repay";
type Side = "mine" | "owed";

// После записи из шторки вкладка перерисовывается заново — открытый раздел запоминается здесь.
let lastView: View = "save";
let lastSide: Side = "mine";

/** Вкладка «Цели»: накопления (подушка и цели) и долги — свои и чужие. */
export function GoalsPage({ quickAdd }: { quickAdd: (preset: QuickAddPreset) => void }) {
  const [view, setView] = useState<View>(lastView);
  const [side, setSide] = useState<Side>(lastSide);
  return (
    <>
      <h1>Цели</h1>
      <Segmented
        label="Раздел целей"
        options={[
          { id: "save", label: "Копить" },
          { id: "repay", label: "Долги" },
        ]}
        value={view}
        onChange={(v) => setView((lastView = v))}
      />
      {view === "save" && <Savings />}
      {view === "repay" && (
        <>
          <Segmented
            label="Чей долг"
            options={[
              { id: "mine", label: "Я должен" },
              { id: "owed", label: "Мне должны" },
            ]}
            value={side}
            onChange={(v) => setSide((lastSide = v))}
          />
          {side === "mine" ? <Debts /> : <Loans quickAdd={quickAdd} />}
        </>
      )}
    </>
  );
}
