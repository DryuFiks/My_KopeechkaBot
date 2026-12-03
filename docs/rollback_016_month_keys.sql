-- Откат данных после sql/016_month_keys.sql — выполнять только вместе с откатом кода, сразу после него.
-- Возвращает даты в вид, который ждёт старый код на UTC-сервере (восточнее UTC — конец предыдущего месяца).
-- Лежит вне sql/, чтобы migrate:up и deploy его не применяли. Повторный запуск ничего не меняет.
-- Если старый код уже успел записать строку того же месяца, строка с 1-м числом не трогается (не удаляется).

UPDATE budgets b
SET month = ((b.month::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM user_settings s WHERE s.user_id = b.user_id), 'Asia/Tbilisi')) AT TIME ZONE 'UTC')::date
WHERE EXTRACT(DAY FROM b.month) = 1
  AND NOT EXISTS (
    SELECT 1 FROM budgets n
    WHERE n.user_id = b.user_id AND n.category = b.category
      AND n.month = ((b.month::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM user_settings s WHERE s.user_id = b.user_id), 'Asia/Tbilisi')) AT TIME ZONE 'UTC')::date
  );

UPDATE income_receipts r
SET month = ((r.month::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM user_settings s WHERE s.user_id = r.user_id), 'Asia/Tbilisi')) AT TIME ZONE 'UTC')::date
WHERE EXTRACT(DAY FROM r.month) = 1
  AND NOT EXISTS (
    SELECT 1 FROM income_receipts n
    WHERE n.source_id = r.source_id
      AND n.month = ((r.month::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM user_settings s WHERE s.user_id = r.user_id), 'Asia/Tbilisi')) AT TIME ZONE 'UTC')::date
  );
