-- MKB-067: budgets.month и income_receipts.month — календарный месяц пользователя, всегда YYYY-MM-01.
-- Раньше туда уходил момент «начало месяца у пользователя», и node-pg превращал его в дату по поясу
-- сервера: на UTC-сервере декабрь для Тбилиси записан как 2026-11-30, для Нью-Йорка как 2026-12-01.
-- Поэтому в старых строках бывает только 1-е число месяца или конец предыдущего (пока пояса сервера и
-- пользователя расходятся меньше чем на сутки), и «+2 дня, обрезать до месяца» даёт нужный месяц.
-- Идемпотентно: после прогона все даты — 1-е число, и ни одна строка больше не подходит.

-- Две строки одного месяца (пользователь менял пояс и задавал лимит заново) — остаётся более новая.
DELETE FROM budgets old USING budgets newer
WHERE old.user_id = newer.user_id AND old.category = newer.category AND old.id < newer.id
  AND date_trunc('month', (old.month + 2)::timestamp) = date_trunc('month', (newer.month + 2)::timestamp);

UPDATE budgets SET month = date_trunc('month', (month + 2)::timestamp)::date
WHERE EXTRACT(DAY FROM month) <> 1;

DELETE FROM income_receipts old USING income_receipts newer
WHERE old.source_id = newer.source_id AND old.id < newer.id
  AND date_trunc('month', (old.month + 2)::timestamp) = date_trunc('month', (newer.month + 2)::timestamp);

UPDATE income_receipts SET month = date_trunc('month', (month + 2)::timestamp)::date
WHERE EXTRACT(DAY FROM month) <> 1;
