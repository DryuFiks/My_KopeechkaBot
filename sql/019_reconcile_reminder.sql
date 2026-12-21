-- MKB-075: ежемесячное напоминание «сверьте баланс». По умолчанию ВЫКЛЮЧЕНО.
-- reconcile_notified — день последней отправки, чтобы не прислать дважды в месяц. Идемпотентно.

ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS remind_reconcile BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE user_settings ADD COLUMN IF NOT EXISTS reconcile_notified DATE NULL;
