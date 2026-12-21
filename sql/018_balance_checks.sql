-- MKB-073: журнал сверок баланса. Пользователь называет реальный остаток, бот сравнивает его
-- со своим расчётным и по желанию записывает разницу обычной операцией (transactions.source = 'recon').
-- Идемпотентно (файл применяется при каждом migrate:up).
CREATE TABLE IF NOT EXISTS balance_checks (
  id              SERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL,
  actual_gel      NUMERIC(14,4) NOT NULL,
  calculated_gel  NUMERIC(14,4) NOT NULL,
  -- факт − расчёт: плюс — денег больше, чем в боте
  difference_gel  NUMERIC(14,4) NOT NULL,
  -- созданная корректировка; NULL — «только запомнить» или всё сошлось
  transaction_id  INTEGER NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_balance_checks_user ON balance_checks (user_id, created_at DESC);
