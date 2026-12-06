# NutriWeek — тестирование

Дата актуальности: 06.12.2026. Счётчики и результаты — из зафиксированных прогонов
от 06.12.2026; в этот документ дополнительно перезапускались только три пакета
(@nutriweek/domain, @nutriweek/shared, @nutriweek/bot) — результаты приведены в разделе
«Перезапуск для сверки».

Все команды — PowerShell 5.1, только `pnpm.cmd`. В каждой новой pwsh-сессии обязательно:

```powershell
$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;$env:PATH"
```

---

## 1. Наборы тестов и счётчики (зафиксировано 06.12.2026)

| Набор | Где | Счётчик | Результат |
|---|---|---|---|
| Domain (чистые доменные расчёты) | packages/domain | **206 тестов, 14 файлов** | ✅ зелёные |
| Shared (контракты, конфиг) | packages/shared | **10 тестов** | ✅ зелёные |
| API unit (без БД) | apps/api/src/**/*.test.ts | **36 тестов** | ✅ 36/36 |
| API интеграционные (реальная PostgreSQL `nutriweek_test`) | apps/api/test/integration | **59 тестов, 4 файла** | ✅ 59/59 |
| Bot (конфиг, CLI, HTTP-клиент) | apps/bot/src | **48 тестов, 4 файла** | ✅ зелёные |

Build обоих пакетов (shared, domain) — exit 0; `pnpm.cmd run build` в apps/api — exit 0;
typecheck apps/api — exit 0; typecheck/test/build/lint apps/bot — exit 0 (всё зафиксировано 06.12.2026).

## 2. Команды запуска

```powershell
# пакеты
pnpm.cmd --filter @nutriweek/domain test
pnpm.cmd --filter @nutriweek/shared test
pnpm.cmd --filter @nutriweek/bot test

# API (из каталога apps/api)
pnpm.cmd run test              # unit: vitest --config vitest.config.ts
pnpm.cmd run test:integration  # интеграционные: vitest --config vitest.integration.config.ts

# корневой агрегат (не перезапускался в этом документе)
pnpm.cmd run test              # pnpm -r test
```

## 3. Как устроены прогоны API

### Unit (`apps/api/vitest.config.ts`, прочитан)

- Без БД; `@nutriweek/shared` и `@nutriweek/domain` подменяются алиасами на TypeScript-исходники
  пакетов, поэтому unit-прогон не требует сборки зависимостей.
- Включение: `src/**/*.test.ts`, environment node.

### Интеграционные (`apps/api/vitest.integration.config.ts`, прочитан)

- Реальное Nest-приложение + реальная PostgreSQL, база `nutriweek_test`
  (URL из `TEST_DATABASE_URL`, см. `.env.example` и `test/integration/helpers/test-env.ts`).
- `pool: 'forks'`, `fileParallelism: false`, `maxWorkers: 1` — файлы идут строго последовательно,
  потому что все работают с одной тестовой БД. В комментарии к конфигу зафиксировано:
  в vitest 5.1.2 нет ни `poolOptions`, ни флага `singleThread`.
- `globalSetup: test/integration/global-setup.ts` (прочитан) перед прогоном:
  1. проверяет доступность PostgreSQL (`assertDatabaseReachable`, понятная ошибка при недоступности);
  2. создаёт базу `nutriweek_test`, если её нет (`ensureTestDatabase`);
  3. применяет закоммиченные миграции: `prisma migrate deploy` через
     `node .\node_modules\prisma\build\index.js migrate deploy` с `DATABASE_URL=TEST_DATABASE_URL`
     (`applyMigrations`; намеренно не `db push` — схема теста = схема продакшена);
  4. полная очистка: `TRUNCATE TABLE <все таблицы public, кроме _prisma_migrations>
     RESTART IDENTITY CASCADE` (`truncateTestDatabase` в helpers/db-admin.ts) —
     ничего не переносится между файлами.
- Таймауты: hook 30 с, test 30 с.

## 4. Сквозной смоук `tools\smoke-plan.mjs`

Запуск (требует поднятый API на 3001 и залитую dev-БД; в этом документе НЕ перезапускался —
результат зафиксирован 06.12.2026):

```powershell
node tools\smoke-plan.mjs
# ожидаемый итог: SMOKE PLAN: OK (0 unexpected statuses)
```

Шаги (код скрипта прочитан; BASE = `http://127.0.0.1:3001/api/v1`, cookie-джар + CSRF):

1. **Health**: `GET /health` → 200; `GET /health/ready` → 200 (база, режим демо/синхронизации).
2. **Регистрация**: `GET /auth/csrf` → 200 (двойной cookie-токен); `POST /auth/register` → 201
   (email вида `smoke.<timestamp>@example.test`, роль USER).
3. **Онбординг** (6 шагов, коды справочников берутся из API, не выдумываются): profile →
   preferences → restrictions → organization → budget-retailers (бюджет 600000 к = 6000 ₽) →
   `GET /nutrition/targets` (цель 2234 ккал — зафиксировано) → onboarding/complete.
4. **Рацион**: `POST /plans/generate` (7 дней, idempotencyKey) → 200/201; план 7 дней / 21 приём
   (зафиксировано); `GET /plans/:id` печатает `energyCoverage`, предупреждения, пример блюда.
5. **Корзина**: `POST /baskets/recalc` → 200/201. Зафиксированный результат: 52 позиции,
   4 сети, ~7600 ₽ против бюджета 6000 ₽ → `isFeasible=false` (INFEASIBLE) + рекомендации
   (remediations); `usesDemoCatalog=true`. Далее `GET /baskets/:id`, `GET /baskets/latest/:planId`.
6. **Список покупок**: `GET /shopping-lists` → группы по сетям; `PATCH /shopping-lists/items/:id`
   → 200; **повторный `GET /baskets/:id` — корзина помечается STALE** (ключевой инвариант:
   правка списка инвалидирует расчёт корзины); `POST /shopping-lists/:id/close`.
7. **Служебное**: `GET /retailers` → 200; `POST /retailers/sync` под USER → **ожидаются 403**;
   `POST /telegram/link-code` → 201/200/**503** (503 — текущее состояние без ключей,
   скрипт принимает его как легальный ответ, см. `report(..., [201, 200, 503])`);
   `GET /admin/stats` под USER → **ожидаются 403**; `POST /auth/logout` → 200/204;
   `GET /plans/current` после logout → **ожидаются 401**.

Ключевые проверяемые инварианты смоука: 403 на админ-маршруты для USER, 503 на Telegram без
ключей, STALE корзины после правки списка, 401 после logout. Итог `OK (0 unexpected statuses)`
зафиксирован 06.12.2026.

## 5. Покрытие цели по калорийности — в работе

`energyCoverage` плана сейчас **0.39** (замер после пересева с улучшенными массами ингредиентов,
зафиксировано 06.12.2026). Ведётся калибровка масс/раскладок, чтобы план ближе подходил к цели.
Это **не завершённая задача**: статус «в работе» (см. BUILD_STATUS.md).

## 6. Перезапуск для сверки (выполнен в этом документе, 06.12.2026)

Разрешено было перезапустить только зелёные пакеты; выполнено:

```text
pnpm.cmd --filter @nutriweek/domain test  → Test Files 14 passed (14), Tests 206 passed (206), exit 0
pnpm.cmd --filter @nutriweek/shared test  → Test Files  1 passed (1),  Tests  10 passed (10), exit 0
pnpm.cmd --filter @nutriweek/bot test     → Test Files  4 passed (4),  Tests  48 passed (48), exit 0
```

Команды apps/api (`test`, `test:integration`, `typecheck`, `build`) в этой сессии НЕ запускались
по указанию задачи (API-сервер занят портом 3001; интеграционные перезапускать запрещено);
их результаты — зафиксированные от 06.12.2026 (36/36, 59/59, exit 0).

## 7. Чего нет

- **E2E (Playwright): не реализовано.** В корневом `package.json` есть скрипт
  `test:e2e` (`pnpm --filter "@nutriweek/e2e" test`), но пакета/каталога `@nutriweek/e2e`
  в монорепо нет (проверено: каталог `e2e/` отсутствует, в `packages/` только
  shared, domain, api-client). Скрипт при запуске упадёт — это задокументированный пробел,
  а не готовый инструментарий.
- **Покрытие кода (coverage): не измеряется.** Ни в одном из vitest-конфигов включён
  `coverage`; порогов нет.
- **Нагрузочные тесты: отсутствуют.** Не проверялись ни пропускная способность, ни поведение
  под конкурентной нагрузкой.
- **CI:** отсутствует (каталог `.github` не найден) — тесты запускаются только вручную.
- **Git:** репозиторий не инициализирован — тесты гоняются по рабочему каталогу без истории.