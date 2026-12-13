import { useEffect, useState } from "react";
import { createLoan, deleteLoan } from "@/entities/loan";
import {
  createTransaction,
  fetchCategoryOptions,
  undoTransaction,
  type TransactionType,
} from "@/entities/transaction";
import { Icon, Segmented, Sheet } from "@/shared/ui";
import { CURRENCIES, CURRENCY_SIGN, formatMoney, mainCurrency, type Currency } from "@/shared/lib/money";
import { parseAmount, useAction } from "@/shared/lib/useAction";
import { haptic } from "@/shared/lib/telegram";
import { pressKey, type Key } from "./lib/keypad";
import { readLastCurrency, saveLastCurrency } from "./lib/lastCurrency";
import { LoanDetails } from "./LoanDetails";

export type QuickAddType = TransactionType | "loan";

export interface QuickAddPreset {
  type: QuickAddType;
  category?: string;
}

const KEYS: Key[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "back"];
const OTHER = "__other__";

/**
 * Быстрый ввод операции в шторке (MKB-052): сумма на своей клавиатуре, категория чипом, сохранить.
 * Пошаговый мастер остаётся по ссылке «Пошагово» — для тех, кто привык.
 */
export function QuickAdd({
  preset,
  onClose,
  onSaved,
  onStepwise,
}: {
  preset: QuickAddPreset;
  onClose: () => void;
  onSaved: (key: string, text: string, undo: () => Promise<unknown>) => void;
  onStepwise: (type: TransactionType) => void;
}) {
  const [type, setType] = useState<QuickAddType>(preset.type);
  const [loan, setLoan] = useState({ borrower: "", dueDate: "" });
  const [value, setValue] = useState("");
  const [currency, setCurrency] = useState<Currency>(() => readLastCurrency(mainCurrency()) ?? mainCurrency());
  const [categories, setCategories] = useState<string[]>([]);
  const [category, setCategory] = useState(preset.category ?? "");
  const [custom, setCustom] = useState("");
  const [note, setNote] = useState("");
  const [showNote, setShowNote] = useState(false);
  const save = useAction();

  useEffect(() => {
    if (type === "loan") return;
    let alive = true;
    fetchCategoryOptions(type)
      .then((r) => alive && setCategories(r.categories))
      .catch(() => alive && setCategories([]));
    return () => {
      alive = false;
    };
  }, [type]);

  const amount = parseAmount(value);
  const borrower = loan.borrower.trim();
  const amountOk = Number.isFinite(amount) && amount > 0;
  const valid = amountOk && (type !== "loan" || (borrower !== "" && loan.dueDate !== ""));
  const chosen = category === OTHER ? custom.trim() : category;
  const shown = preset.category && !categories.includes(preset.category) ? [preset.category, ...categories] : categories;
  const sign = type === "income" ? "+" : "−";
  const missing = !amountOk ? "Введите сумму" : "Укажите, кому и когда вернёт";

  async function submit() {
    if (type === "loan") {
      const { id } = await createLoan({
        borrower,
        amount,
        currency,
        note: note.trim() || null,
        dueDate: loan.dueDate,
      });
      saveLastCurrency(currency, mainCurrency());
      onSaved(`loan:${id}`, `В долг: ${formatMoney(amount, currency)} · ${borrower}`, () => deleteLoan(id));
      return;
    }
    const { id } = await createTransaction({
      type,
      amount,
      currency,
      category: chosen || null,
      note: note.trim() || null,
    });
    saveLastCurrency(currency, mainCurrency());
    const text = `Записано: ${sign}${formatMoney(amount, currency)}${chosen ? ` · ${chosen}` : ""}`;
    onSaved(`tx:${id}`, text, () => undoTransaction(id));
  }

  return (
    <Sheet title="Новая операция" onClose={onClose}>
      <Segmented
        label="Тип операции"
        options={[
          { id: "expense", label: "Расход" },
          { id: "income", label: "Доход" },
          { id: "loan", label: "В долг" },
        ]}
        value={type}
        onChange={(t) => {
          setType(t);
          setCategory("");
        }}
      />
      <p className={`qa-amount${value ? "" : " qa-amount--empty"}`} aria-live="polite">
        {sign}
        {value || "0"}
        {" "}
        {CURRENCY_SIGN[currency]}
      </p>
      <div className="qa-currencies" role="group" aria-label="Валюта">
        {CURRENCIES.map((c) => (
          <button
            key={c}
            className={`chip chip--soft${c === currency ? " is-active" : ""}`}
            aria-pressed={c === currency}
            onClick={() => setCurrency(c)}
          >
            {CURRENCY_SIGN[c]} {c}
          </button>
        ))}
      </div>
      {type === "loan" && <LoanDetails value={loan} onChange={setLoan} />}
      {type !== "loan" && (
        <div className="month-chips" role="group" aria-label="Категория">
          {shown.map((c) => (
            <button
              key={c}
              className={`chip${c === category ? " is-active" : ""}`}
              aria-pressed={c === category}
              onClick={() => setCategory(c === category ? "" : c)}
            >
              {c}
            </button>
          ))}
          <button
            className={`chip${category === OTHER ? " is-active" : ""}`}
            aria-pressed={category === OTHER}
            onClick={() => setCategory(OTHER)}
          >
            <Icon name="plus" size={16} /> Другая
          </button>
        </div>
      )}
      {type !== "loan" && category === OTHER && (
        <div className="form">
          <input
            aria-label="Название категории"
            placeholder="Название категории"
            maxLength={60}
            value={custom}
            autoFocus
            onChange={(e) => setCustom(e.target.value)}
          />
        </div>
      )}
      <div className="keypad">
        {KEYS.map((k) => (
          <button
            key={k}
            aria-label={k === "back" ? "Стереть" : k === "," ? "Запятая" : k}
            onClick={() => {
              haptic("tap");
              setValue((v) => pressKey(v, k));
            }}
          >
            {k === "back" ? "⌫" : k}
          </button>
        ))}
      </div>
      {showNote ? (
        <div className="form">
          <input
            aria-label="Комментарий"
            placeholder="Комментарий"
            maxLength={200}
            value={note}
            autoFocus
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      ) : (
        <button className="link" onClick={() => setShowNote(true)}>
          <Icon name="comment" size={18} /> Комментарий
        </button>
      )}
      <button className="primary wide" disabled={!valid || save.busy} onClick={() => void save.run(submit)}>
        <Icon name="check" /> {valid ? `Сохранить ${sign}${formatMoney(amount, currency)}` : missing}
      </button>
      {save.error && (
        <p className="hint" role="alert">
          {save.error}
        </p>
      )}
      {type !== "loan" && (
        <button className="link center" onClick={() => onStepwise(type)}>
          Пошаговый ввод
        </button>
      )}
    </Sheet>
  );
}
