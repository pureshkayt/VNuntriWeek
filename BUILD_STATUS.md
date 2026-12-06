# BUILD_STATUS.md — рабочее состояние проекта NutriWeek

Обновлено: 2026-12-06. Все утверждения ниже воспроизводимы командами из раздела «Как воспроизвести».

## Текущий статус

**NOT READY FOR RELEASE** — идёт достройка web, bot, e2e, Docker и документации.
Целевой итоговый статус после достройки: **READY WITH EXTERNAL BLOCKERS** (список блокеров ниже, они не имитируются).

Ядро (`packages/shared`, `packages/domain`, `apps/api`) работает, покрыто тестами и проверено живыми прогонами против PostgreSQL `nutriweek_dev`.

## Что подтверждено проверками

| Проверка | Результат |
| --- | --- |
| `pnpm.cmd run test` в `packages/domain` | 206 тестов зелёные, 14 файлов |
| `pnpm.cmd run typecheck` / `run build` в `packages/domain` | exit 0 |
| `packages/shared` (контракты Zod) | 10 тестов зелёные, build exit 0 |
| `pnpm.cmd --filter @nutriweek/bot typecheck` / `test` / `build` / `lint` | exit 0; 4 тестовых файла, 48 тестов зелёные |
| `node apps\bot\dist\main.js` без `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME` | exit 1, сообщение «Бот не запущен: без обязательных переменных обращение к Telegram API невозможно», сетевых обращений нет |
| `GET /api/v1/plans/:planId` в живом API | `energyCoverage: 0.17`, `perPersonPerDay.kcal: 382`, 4 предупреждения с конкретными числами порций |
| `apps/api` интеграционные тесты (`vitest run --config vitest.integration.config.ts`, БД `nutriweek_test`, 49 таблиц, TRUNCATE CASCADE) | `test/integration/auth.flow.test.ts` — 12 тестов зелёные |
| `node tools\smoke-plan.mjs` против живого API | `SMOKE PLAN: OK (0 unexpected statuses)` |
| Агрегация питания плана | сверена независимым пересчётом всех 21 блюд через `computeRecipeNutrition`/`scaleRecipeToGrams` — совпадение до 1 ккал: 5348 ккал / белки 334 г / жиры 194 г / углеводы 556 г за неделю |

Смоук-прогон проходит весь сквозной сценарий: регистрация и онбординг → цели питания → генерация рациона (7 дней, 21 приём) → корзина и оптимизация покупки → список покупок по сетям → ручная правка позиции → пересчёт корзины → Telegram → админ-границы → logout.

Фактические числа смоука (демо-каталог, Барнаул, бюджет 6000 ₽/неделя, домохозяйство 2 человека):

- 52 позиции спроса, покрыты 4 сетями: Магнит 15 поз. 1886,50 ₽ + доставка 149 ₽; Пятёрочка 19 поз. 2748,00 ₽ + 99 ₽; Самокат 13 поз. 1898,70 ₽ + 0 ₽; Ярче 5 поз. 839,50 ₽.
- Итог корзины 7620,70 ₽ при бюджете 6000 ₽ → статус `INFEASIBLE`, рекомендации: «уменьшить порции примерно на 22 %», «поднять недельный бюджет минимум на 1621 ₽».
- `PATCH /api/v1/shopping-lists/items/:itemId` → 200, после правки `GET /api/v1/baskets/:id` → статус `STALE`, итог 762070 → 755092 копеек.
- `POST /api/v1/telegram/link-code` → 503 `INTEGRATION_UNAVAILABLE` (бот не настроен) — честный ответ вместо фиктивного deep-link.
- `POST /api/v1/retailers/sync` и `GET /api/v1/admin/stats` для роли USER → 403; `POST /api/v1/auth/logout` → 204; `GET /api/v1/plans/current` после logout → 401.

## Изменения этой итерации

1. **Покрытие целевой калорийности (новое).** `packages/domain/src/planning/plan-builder.ts`:
   - доли суточной нормы по слотам (`BASE_SLOT_SHARE`: завтрак 0.25, обед 0.40, ужин 0.35, перекус 0.15, нормируются по активным слотам);
   - `energyCoverage` — отношение плановой энергии к цели на домохозяйство; `perPersonPerDay` — средние КБЖУ на человека в сутки (новые поля `PlanDraft`);
   - предупреждение и запись `DecisionRecord(code: 'ENERGY_COVERAGE', subjectType: 'plan')`, если покрытие вне диапазона 0.85–1.15;
   - предупреждение по каждому слоту с конкретным числом порций («увеличьте порции до N», не выше валидного лимита 12);
   - aggregate-значение `nutrition.servings` исправлено с бессмысленной `1` на `daysCount`, поэтому `perServing` корректно читается как «среднее на день рациона»;
   - **+8 тестов** в `packages/domain/src/planning/plan-builder.test.ts` (итого 31 тест в этом файле).
   - API отдаёт новые поля: `energyCoverage`, `perPersonPerDay` в `GET /api/v1/plans/:id` и `optimizationMeta`.
2. **Контракт `updateListItemSchema`** (`packages/shared`): `itemId` в теле теперь опционален (ID берётся из URL) + требование «указано хотя бы одно изменение»; контроллер `shopping.controller.ts` сверяет `itemId` из тела и из URL и отвечает 422 при расхождении. Устраняло 422 в смоуке.
3. **Telegram**: `telegram.service.ts` при отсутствии `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME` отвечает 503 `INTEGRATION_UNAVAILABLE` со списком `requiredEnv` вместо 201 с `deepLink: null`; `assertInternalToken` при отсутствии `INTERNAL_API_TOKEN` — аналогично.
4. **Инструмент смоука** `tools/smoke-plan.mjs`: корректная обработка «голых массивов» в ответах `/auth/sessions` и `/notifications`; вывод `energyCoverage`, `perPersonPerDay` и текстов предупреждений плана.
5. Удалены временные диагностические скрипты (`apps/api/prisma/check-*.ts`, `check-*.mjs`).

## Известные проблемы и незавершённые участки

1. **Энергетическая недостаточность плана (данные, не расчёт).** План на домохозяйство из 2 человек даёт 764 ккал/сутки при расчётной цели 4650 ккал/сутки (цель 2234 ккал на человека) — покрытие ~17 %. Причина: заниженные массы порций в сид-рецептах (овсяная каша ~326 г на 2 порции, чечевичный суп ~112 г на 2 порции, запеканка ~92 г). Планировщик **не меняет порции молча**: он честно сообщает покрытие и рекомендует конкретные порции (решение зафиксировано в `DecisionRecord`). Ведётся калибровка масс в `apps/api/prisma/seed-data.ts`.
2. **`apps/api` typecheck содержит 10 ошибок в тестовых файлах зоны рецептов/каталога** (`catalog.service.test.ts` — неиспользуемый импорт и фикстура `FakeAudit`, не реализующая приватные поля `AuditService`; `recipes.service.test.ts` — то же плюс запись в read-only свойства и несуществующий тип `UserContextPort`). Синтаксическая ошибка, из-за которой API падал (дубль `import { z }` в `recipes.controller.ts`), исправлена: API поднят, все 16 модулей замаплены, смоук проходит. Чинится параллельно; предлагаемое решение — ввести порт `AuditPort`, а не подавлять типы.
3. **Не создано:** `e2e/` (Playwright), CI, git-репозиторий. Docker-артефакты (`Dockerfile.api`, `Dockerfile.web`, `Dockerfile.bot`, `docker-compose.yml`, `.dockerignore`) написаны, но **не проверены запуском: docker на машине разработки отсутствует**.
4. **`apps/bot` завершён** (см. строку про бота в таблице проверок): живой запуск невозможен без внешних ключей — `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, а также `INTERNAL_API_TOKEN` (должен совпадать в `apps/api/.env` и `apps/bot/.env`).
5. **Документация**: `README.md`, `ARCHITECTURE.md`, `API.md`, `INTEGRATIONS.md`, `TESTING.md`, `DEPLOYMENT.md`, `RELEASE_CHECKLIST.md`, `.env.example` (требуется добавить `INTERNAL_API_TOKEN`) — в работе; этот файл ведётся как рабочий журнал состояния.
6. `apps/web` содержит onboarding/login/register и UI-примитивы; страницы плана, корзины, списка покупок и профиля — в работе.

## Внешние блокеры (фиксируются, а не имитируются)

- Нет ключей и договорного доступа к каталогам и ценам Магнит / Ярче / Пятёрочка / Самокат. Используется DEMO-каталог с явной маркировкой: `usesDemoCatalog: true`, `confidence: ESTIMATED`, причина `DEMO_SOURCE`. Реальные сети подключаются через контракт `RetailerProvider`.
- Нет SMTP: `POST /api/v1/auth/password/reset` возвращает 404 (восстановление пароля не работает без почты).
- Не настроен Telegram: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `INTERNAL_API_TOKEN` отсутствуют → `POST /api/v1/telegram/link-code` = 503 `INTEGRATION_UNAVAILABLE`.
- Пищевая ценность ингредиентов не сверена с верифицированными базами (USDA, ГКУ «Хилтон» не использовался): 95 значений `EXACT` из этикеток, остальные `ESTIMATED` с источниками «Локальный справочник NutriWeek (не верифицирован)», «Этикетки типовых производителей (обобщённые)», «Таблицы пищевой ценности (расчёт по составу)».
- Redis не требуется для локального запуска (опционален).

## Как воспроизвести

```powershell
$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;$env:PATH"

# 1. Пакеты и сборки (порядок важен: API использует dist-сборки пакетов)
Set-Location C:\Projects\nutriweek
pnpm.cmd install
pnpm.cmd --filter @nutriweek/shared build
pnpm.cmd --filter @nutriweek/domain build

# 2. База данных
Set-Location C:\Projects\nutriweek\apps\api
node .\node_modules\prisma\build\index.js migrate deploy
pnpm.cmd run db:seed

# 3. Тесты
pnpm.cmd --filter @nutriweek/domain test
pnpm.cmd --filter @nutriweek/shared test
pnpm.cmd run test
pnpm.cmd run test:integration     # требует TEST_DATABASE_URL (nutriweek_test)

# 4. API и смоук
pnpm.cmd dev                      # http://127.0.0.1:3001/api/v1, Swagger: /docs
Set-Location C:\Projects\nutriweek
node tools\smoke-plan.mjs         # ожидает: SMOKE PLAN: OK (0 unexpected statuses)
```

Регистрация для ручных проверок: `POST /api/v1/auth/register` с `{ email, password (не короче 10 символов), displayName, consentAccepted: true }` → 201 и куки `nw_session`, `nw_csrf`.

## Правила порядка пересборок (важно)

Изменил `packages/domain` или `packages/shared` → `pnpm.cmd run build` в этом пакете → перезапуск `apps/api` (`tsx watch` не отслеживает `dist`) → повторить смоук. Проверка порта перед стартом: `Get-NetTCPConnection -LocalPort 3001 -State Listen`.

## Параллельные работы (зоны не пересекаются)

- recipes + catalog API-модули: `apps/api/src/modules/recipes`, `catalog`
- веб-клиент: `apps/web`, `packages/api-client`
- Telegram-бот: `apps/bot`
- калибровка сид-данных: `apps/api/prisma/seed-data.ts`
- я иду: `packages/domain`, `packages/shared`, остальной `apps/api`, `tools`, документация, e2e, Docker, финальный отчёт
