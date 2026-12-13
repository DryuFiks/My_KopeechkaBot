# Security & E2E audit (MKB-015)

Согласовано с пользователем: вместо тестовой Postgres/testcontainers и полноценных
E2E-тестов — аудит существующего кода (подтверждающий, что защита реально есть, а не
просто подразумевается) плюс чек-лист ручной проверки. В проекте нет CI и нет
Docker-инфраструктуры; добавление их — отдельная по объёму задача, не часть этого
чек-листа.

## Изоляция по user_id

Проверен каждый SQL-запрос, касающийся таблиц с пользовательскими данными
(`transactions`, `budgets`, `categories`, `recurring_payments`, `savings_goals`,
`user_settings`) — в `src/db.ts`, `src/db/budget.ts`, `src/db/payments.ts`,
`src/db/goals.ts`, `src/db/settings.ts`, и оставшиеся прямые `pool.query` в
`src/features/*.ts`/`src/handlers/**/*.ts`.

**Результат: без замечаний.** Каждый запрос к пользовательским данным фильтрует по
`user_id`, полученному из `ctx.from.id` (аутентифицированный Telegram-пользователь), а
не из пользовательского текста или callback_data.

Два запроса не фильтруют по `user_id` намеренно — оба внутренние, вызываются только
планировщиком напоминаний (`src/reminders.ts`), никогда напрямую командой/кнопкой
пользователя:
- `getRemindablePayments()` (`src/db/payments.ts`) — по определению должен видеть
  платежи всех пользователей, чтобы разослать напоминания.
- `markPaymentNotified(id)` — `id` берётся не из ввода пользователя, а из строки,
  только что прочитанной тем же планировщиком из БД.
- `getActivityStats()` (`src/db/admin.ts`, MKB-045) — только счётчики (пользователей, операций)
  по всем пользователям, без строк; вызывается лишь утренней сводкой администратору
  (`src/adminAlerts.ts`), уходит только на `ADMIN_TELEGRAM_ID`.
- `getEveningCandidates()` / `markEveningNotified(userId, day)` (`src/db/reminders.ts`, MKB-057) — только
  пользователи, сами включившие вечернее напоминание; планировщик (`src/userReminders.ts`) пишет каждому
  только ему, текст без данных. Кнопки `evening:nospend` / `evening:off` действуют на `ctx.from.id`.
- `getDigestCandidates()` / `markDigestSent()` (MKB-058) — только включившие итоги недели; сводка собирается
  запросами с `user_id` получателя и уходит только ему. Кнопка `digest:off` — на `ctx.from.id`.

### Callback-data с id: проверка на подбор чужого id

Отдельно проверено: может ли пользователь, подставив чужой id в callback_data
(`undo:<id>`, `delpay:<id>:...`, `paypause:<id>`, `delgoal:<id>:...`,
`payrem:<id>:...`), прочитать/изменить/удалить чужую запись.

| Callback | Хендлер | Проверка владельца |
| --- | --- | --- |
| `undo:<id>` | `handlers/textFlow.ts` | `DELETE ... WHERE id=$1 AND user_id=$2` |
| `paypause:<id>` | `features/payments.ts` | `UPDATE ... WHERE id=$1 AND user_id=$2` |
| `delpay:<id>:yes\|no` | `features/payments.ts` | `DELETE ... WHERE id=$1 AND user_id=$2` |
| `payrem:<id>:record\|skip` | `features/payments.ts` | `findPayment(ctx.from.id, id)` + напоминание изначально отправлено только владельцу |
| `loan:<id>:return\|reopen\|snooze\|mute` | `features/loans.ts` | `UPDATE loans ... WHERE id=$1 AND user_id=$2` |
| `loandel:<id>:ask\|yes\|no` | `features/loans.ts` | `DELETE FROM loans WHERE id=$1 AND user_id=$2` |
| `/api/loans/:id` (MKB-072) | `nest/api/loans.controller.ts` | те же функции `db/loans.ts`, id пользователя только из initData |
| `delgoal:<id>:yes\|no` | `features/goals.ts` | `UPDATE ... WHERE id=$1 AND user_id=$2` |
| `cat:<index>` | `handlers/textFlow.ts` | не id в БД — индекс в `flow.categoryOptions`, привязанном к `flows.get(uid)` в памяти процесса |
| `PUT /api/transactions/:id` (MKB-053) | `nest/api/transactions.controller.ts` | `findTransaction` и `UPDATE ... WHERE id=$1 AND user_id=$2`; чужой id → 404, строка не меняется (проверено интеграционно); сумма в лари считается на сервере |
| `POST /api/payments/:id/toggle`, `DELETE /api/payments/:id` (MKB-059) | `nest/api/payments.controller.ts` | `togglePaymentActive` / `deletePayment` — `WHERE id=$1 AND user_id=$2`; чужой id → 404 / `deleted: false` |
| `POST /api/debts/:id/close` (MKB-060) | `nest/api/debts.controller.ts` | `UPDATE ... WHERE id=$1 AND user_id=$2 AND closed_at IS NULL`; чужой или уже закрытый → `closed: false` |

Ни один callback-хендлер не выполняет `WHERE id=$1` без `AND user_id=$2` — подбор чужого
id по возрастающей нумерации не даёт доступа к чужим данным.

## admin-only действия

Единственные административные действия — `action:restart` (`handlers/menuActions.ts`) и
`/health` (`features/health.ts`, добавлена в MKB-016). Обе используют одну и ту же
проверку: `ADMIN_TELEGRAM_ID` из `.env`, `ctx.from.id` должен строго совпадать; при
несовпадении — отказ без утечки того, что команда вообще существует для админа.

## Журнал событий и отзывы (MKB-047)

- `events` хранит только факт действия (`app_open`, `tx_created`, `goal_contribute`, `reminder_tapped`,
  `feedback`) и источник (`bot`/`webapp`) — без сумм, категорий и текстов. `user_id` берётся из
  `ctx.from.id` или подписанного initData, как и везде. Запись — «выстрелил и забыл»: сбой не ломает действие.
- «Стереть все данные» удаляет и строки `events` (`src/db/eraseUser.ts`).
- Отзыв (`/feedback`, `POST /api/feedback`) уходит только на `ADMIN_TELEGRAM_ID`, HTML экранируется,
  длина ≤ 1000, не чаще раза в 30 секунд на пользователя; в БД сам текст не сохраняется.

## Идемпотентность повторных callback/update

| Действие | Защита |
| --- | --- |
| Сохранение операции (`flow:save`) | `flows.delete(uid)` — синхронно, до первого `await`; повторный/гоночный callback не находит pending flow → отказ, без повторной вставки |
| Отмена операции (`undo:<id>`, `undocmd:<id>:yes`) | `DELETE ... WHERE id=... RETURNING *` — второй вызов находит 0 строк, явно сообщает «уже отменено» |
| Удаление платежа/закрытие цели (`delpay`, `delgoal`) | `DELETE`/`UPDATE ... WHERE active` — второй вызов находит 0 строк |
| Напоминание о платеже (`payrem:<id>:record`) | `last_notified` не даёт планировщику прислать повторное напоминание в тот же день; сам тап дополнительно защищён `Set<number>` от гонки одновременных callback |
| Долг (`lend:save`, `loan:<id>:return`) | мастер убирается из `loanFlows` до первого `await`; повторное «Вернул» находит 0 строк; напоминание после отправки снимает `remind_on` |
| Навигация по меню (`menu:*`, `dash:*`, `stats:*`, `trend:*`) | Idempotent by construction — рендерят состояние заново, без побочных эффектов |

Все перечисленные случаи подсчитываются в `src/metrics.ts` (`recordIdempotentGuardHit`)
и видны через `/health`.

## Утечка чувствительных данных в ошибках

`src/middleware/safe.ts` классифицирует пойманную ошибку (`messageForError`) и **никогда**
не показывает пользователю сырой текст исключения — только один из трёх фиксированных
текстов (ошибка пользователя / временный сбой БД / обобщённая ошибка). Само исключение
целиком уходит только в `logger.error`, который дополнительно редактирует секреты
(`BOT_TOKEN`, `postgres://...` — `src/logger.ts`). Покрыто тестом:
`src/middleware/safe.test.ts` — включая кейс "SQL-ошибка с паролем в тексте не должна
попасть в ответ пользователю".

## Чек-лист «Обязательные проверки» (план Sprint 4)

| Проверка | Статус |
| --- | --- |
| Успешная запись дохода/расхода и отображение в истории/сводках | Ручная проверка (см. `docs/RELEASE_CHECKLIST.md`, смоук-чек-лист) |
| Неверная сумма, неизвестная валюта, пустая категория, длинная заметка | Автотест: `src/parser.test.ts` |
| Повторный callback, двойной submit, повторная доставка update | См. таблицу идемпотентности выше — код, не тест (нет тестовой БД) |
| Отмена до сохранения и `/undo` после сохранения | Ручная проверка + код-ревью (таблица выше) |
| Доступ к чужим данным запрещён | Аудит выше — без замечаний |
| Ошибка БД/API не раскрывает SQL, токены и stack trace пользователю | Автотест: `src/middleware/safe.test.ts` |
| Курс валюты: свежий, устаревший, отсутствующий; расчёт использует курс на момент записи | Автотест: `src/currencies.test.ts` (конвертация с фейковыми курсами); "на момент записи" — код: `amount_gel` считается и сохраняется при вставке, задним числом не пересчитывается |
| Границы месяца/года, часовой пояс, високосный год, операции около полуночи | Автотест: `src/timezone.test.ts`, `src/period.test.ts` (включая переход на летнее время) |
| Миграция на пустой базе и обновление существующей базы | Ручная проверка перед релизом (`docs/RELEASE_CHECKLIST.md`) — все миграции идемпотентны (`IF NOT EXISTS`) |
| `npm run format:check`, `npm run lint`, `npm run build`, тесты — обязательный pre-commit/CI gate | pre-commit: да (`.husky/pre-commit`); CI: отсутствует в проекте — вне объёма этой задачи |

## Вне объёма (сознательно)

- Полноценные E2E на тестовой Postgres (testcontainers или аналог) — требует отдельной
  инфраструктуры, решено с пользователем не делать в рамках этой задачи.
- Нагрузочное/конкурентное тестирование (два пользователя одновременно в реальной БД) —
  без тестовой БД не автоматизировать; код-ревью показывает, что все запросы уже
  scoped по `user_id`, поэтому параллельные пользователи структурно не пересекаются.
- CI — в проекте нет настроенного CI-раннера; `npm run check` — команда, которую туда
  нужно будет воткнуть, если/когда CI появится.
