-- MKB-065: тенге (KZT) и турецкая лира (TRY) + основная валюта пользователя на всех экранах.
-- Идемпотентно: ограничения пересоздаются, ALTER ... TYPE в тот же тип ничего не меняет.

ALTER TABLE transactions DROP CONSTRAINT IF EXISTS transactions_currency_check;
ALTER TABLE transactions ADD CONSTRAINT transactions_currency_check
  CHECK (currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD'));

ALTER TABLE recurring_payments DROP CONSTRAINT IF EXISTS recurring_payments_currency_check;
ALTER TABLE recurring_payments ADD CONSTRAINT recurring_payments_currency_check
  CHECK (currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD'));

ALTER TABLE user_settings DROP CONSTRAINT IF EXISTS user_settings_display_currency_check;
ALTER TABLE user_settings ADD CONSTRAINT user_settings_display_currency_check
  CHECK (display_currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD'));

ALTER TABLE income_sources DROP CONSTRAINT IF EXISTS income_sources_currency_check;
ALTER TABLE income_sources ADD CONSTRAINT income_sources_currency_check
  CHECK (currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD'));

ALTER TABLE planned_expenses DROP CONSTRAINT IF EXISTS planned_expenses_currency_check;
ALTER TABLE planned_expenses ADD CONSTRAINT planned_expenses_currency_check
  CHECK (currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD'));

ALTER TABLE account_balances DROP CONSTRAINT IF EXISTS account_balances_currency_check;
ALTER TABLE account_balances ADD CONSTRAINT account_balances_currency_check
  CHECK (currency IN ('GEL', 'KZT', 'TRY', 'RUB', 'USD'));

-- Суммы в GEL хранятся с 4 знаками: при 2 знаках лимит «100 000 ₸» возвращался бы как «99 999,xx ₸».
ALTER TABLE transactions ALTER COLUMN amount_gel TYPE NUMERIC(14,4);
ALTER TABLE budgets ALTER COLUMN limit_gel TYPE NUMERIC(14,4);
ALTER TABLE savings_goals ALTER COLUMN target_gel TYPE NUMERIC(14,4);
ALTER TABLE savings_goals ALTER COLUMN saved_gel TYPE NUMERIC(14,4);
ALTER TABLE debts ALTER COLUMN balance_gel TYPE NUMERIC(14,4);
ALTER TABLE debts ALTER COLUMN min_payment_gel TYPE NUMERIC(14,4);
