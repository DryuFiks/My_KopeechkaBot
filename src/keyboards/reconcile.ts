// MKB-073: клавиатуры мастера «Сверка баланса».

import { InlineKeyboard } from "grammy";
import type { TransactionType } from "../parser";

/** Категории — по индексу в списке, сохранённом во flow (лимит callback_data 64 байта). */
export function reconcileCategoryKeyboard(categories: string[]): InlineKeyboard {
  const keyboard = new InlineKeyboard();
  categories.forEach((category, index) => {
    keyboard.text(category, `recon:cat:${index}`);
    if (index % 2 === 1) keyboard.row();
  });
  if (categories.length % 2 === 1) keyboard.row();
  return keyboard.text("⬅️ Назад", "recon:back").text("❌ Отмена", "flow:cancel");
}

export function reconcileConfirmKeyboard(kind: TransactionType): InlineKeyboard {
  return new InlineKeyboard()
    .text(kind === "expense" ? "✅ Записать как расход" : "✅ Записать как доход", "recon:save")
    .row()
    .text("🏷 Другая категория", "recon:cats")
    .text("📝 Только запомнить", "recon:note")
    .row()
    .text("🧾 Проверить историю", "action:history")
    .text("❌ Отмена", "flow:cancel");
}

export const reconcileMatchKeyboard = new InlineKeyboard().text("✅ Готово", "recon:note");
