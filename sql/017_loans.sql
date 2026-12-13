-- MKB-071: деньги, которые пользователь дал в долг (не путать с debts — там долги самого пользователя).
-- Это не расход и не доход: невозвращённая сумма только уменьшает остаток. Идемпотентно.
CREATE TABLE IF NOT EXISTS loans (
  id           SERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL,
  borrower     VARCHAR(60) NOT NULL,
  amount       NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency     VARCHAR(3) NOT NULL CHECK (currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD')),
  -- Курс на день выдачи; возврат прибавляет к остатку ровно эту же сумму.
  amount_gel   NUMERIC(14,4) NOT NULL CHECK (amount_gel > 0),
  note         VARCHAR(200) NULL,
  due_date     DATE NOT NULL,
  -- Когда напомнить: сначала дата возврата; NULL — напоминание отправлено или выключено.
  remind_on    DATE NULL,
  returned_at  TIMESTAMPTZ NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_loans_user_id ON loans (user_id);
