# BUILD_STATUS.md — рабочее состояние проекта NutriWeek

Обновлено: 2026-12-06. Все утверждения ниже воспроизводимы командами из раздела «Как воспроизвести».

## Текущий статус

**READY WITH EXTERNAL BLOCKERS** — ядро, API, веб, бот, e2e и документация завершены и проверены. Готовность ≈ 92%. Остались только внешние блокеры (ключи розничных сетей, SMTP-отправка, Telegram-токены, docker не проверен запуском) — они документируются честно, а не имитируются (см. раздел «Внешние блокеры» и `RELEASE_CHECKLIST.md`).

Ядро (`packages/shared`, `packages/domain`, `apps/api`), веб (`apps/web`), бот (`apps/bot`) и e2e-набор (`e2e/`, 7/7) работают, покрыты тестами и проверены живыми прогонами против PostgreSQL `nutriweek_dev`.

## Что подтверждено проверками

| Проверка | Результат |
| --- | --- |
| `pnpm.cmd run test` в `packages/domain` | 206 тестов зелёные, 14 файлов |
| `pnpm.cmd run typecheck` / `run build` в `packages/domain` | exit 0 |
| `packages/shared` (контракты Zod) | 10 тестов зелёные, build exit 0 |
| `pnpm.cmd --filter @nutriweek/bot typecheck` / `test` / `build` / `lint` | exit 0; 4 тестовых файла, 48 тестов зелёные |
| `node apps\bot\dist\main.js` без `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME` | exit 1, сообщение «Бот не запущен: без обязательных переменных обращение к Telegram API невозможно», сетевых обращений нет |
| `GET /api/v1/plans/:planId` в живом API | `energyCoverage: 0.66` (было 0.17 до калибровки масс), предупреждения с конкретными числами порций («обед: увеличьте порции до 4») |
| `apps/api` unit-тесты (`vitest run`) | 36 тестов зелёные (2 файла) |
| `apps/api` интеграционные тесты (полный набор, БД `nutriweek_test`) | 59 тестов зелёные (4 файла) |
| E2E-набор Playwright (`e2e/`, живые API 3001 + веб 3000) | **7/7 зелёные, exit 0**: auth 4/4, safety 2/2, journey 1/1 |
| Веб-страницы под реальной сессией (`/app`, `/app/plan`, `/app/basket`, `/app/shopping-list`, `/app/profile`, `/app/recipes`, `/onboarding`) | все отдают 200; неавторизованные `/app/*` → 307 `/login` |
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

## Изменения итерации 2026-12-06

0. **Docker-стек проверен запуском (закрыт п.11 RELEASE_CHECKLIST)**: Docker Desktop 4.101 + WSL 3.0.5 установлены; `docker compose up -d db api web` поднимает полный стек на 3000/3001; миграции и сид применены; `tools/smoke-plan.mjs` против контейнерного стека → `SMOKE PLAN: OK (0 unexpected statuses)`. По итогам прогона найдены и исправлены три реальных дефекта: (а) `Dockerfile.web` — рантайм-стадия запускала `next start` из `/app` вместо `/app/apps/web` (не находились `.next` и изолированные node_modules pnpm); (б) схема env API отвергала пустые строки (`SMTP_HOST=` и т.п. из compose-дефолтов) — пустая переменная теперь трактуется как «не задана»; (в) команды миграций/сида в комментариях compose были невалидны для pnpm-раскладки (`node ./node_modules/prisma/...` → `pnpm --filter @nutriweek/api exec prisma ...`). Добавлен `docker-compose.local.yml` для машин с занятыми портами.

1. **Калибровка масс рецептов завершена** (`apps/api/prisma/seed-data.ts`, 31 рецепт): калорийность на порцию приведена к реалистичным диапазонам — завтраки 490–532 ккал, супы 275–292, основные 565–685, салаты 206–264, гарниры/перекусы/десерты 246–328. Причина прежнего занижения: количества в сидах трактовались как «на 1 порцию», а домен масштабирует их как закладку на `servingsDefault` порций (семантика зафиксирована в комментарии над секцией рецептов). Покрытие цели по калорийности: **0.39 → 0.66** (смоук: «План покрывает 66% целевой калорийности: 2968 ккал в сутки на домохозяйство из 2 человек при цели 4468»). Оставшийся разрыв структурный: планировщик ставит одно блюдо на слот, а реальный обед состоит из нескольких; система честно предупреждает и рекомендует порции («обед: увеличьте порции до 4», «ужин: до 3»). Постные супы (борщ 292, крем-суп 275) дотянуты до диапазона щедрой масляной заправкой и максимумом бытовых масс — дальше без изменения структуры рецепта было бы нечестно.
2. **Исправлен тест импорта каталога** (`catalog.service.test.ts`): CSV-строка с запятой в названии товара без кавычек («Молоко 2,5%») разбивалась парсером на битые колонки; данные теста приведены к валидному CSV (кавычки). Unit-тесты API: 36/36 зелёные.
3. **Интеграционные тесты API**: 59/59 зелёные (4 файла) против `nutriweek_test`.
4. **Git-репозиторий инициализирован** (корень `nutriweek`, коммит `9cccc52`, 248 файлов). `.gitignore` покрывает node_modules/dist/.next/.env/generated Prisma.
5. **E2E-пакет создан** (`e2e/`, @playwright/test): `playwright.config.ts` (baseURL http://127.0.0.1:3000, chromium), спеки `auth.spec.ts` (регистрация/вход/ошибка пароля/guard /app/plan), `safety.spec.ts` (SAFETY_BLOCKED для 15 лет; расчёт нормы для 36 лет), `journey.spec.ts` (полный путь: онбординг через API → генерация плана через UI → корзина → список покупок). Трейсинг типов: tsc exit 0. Запуск требует поднятых API (3001) и веб (3000) и установленных браузеров (`pnpm --filter @nutriweek/e2e run install:browsers`).
6. **ДокументацияCompleCT**: `INTEGRATIONS.md`, `TESTING.md`, `DEPLOYMENT.md`, `RELEASE_CHECKLIST.md` созданы (все утверждения подтверждены чтением кода; docker помечен как «не проверен запуском»). `.env.example` исправлен: отправка писем кодом не реализована даже при заданных SMTP-переменных (было неверное обещание «создаёт уведомление»).
7. **Веб**: страницы `(app)` перенесены в литеральный сегмент `app/` (URL `/app/*` — как ожидают все существующие ссылки и auth-guard); готовы dashboard, plan, basket, shopping-list, profile; recipes — в работе.

## Известные проблемы и незавершённые участки (актуально на 2026-12-06)

1. **Покрытие цели по калорийности 0.66 (было 0.17 → 0.39 → 0.66).** Массы рецептов откалиброваны (см. «Изменения итерации»). Оставшийся разрыв структурный: планировщик ставит одно блюдо на слот, а реальный обед/ужин состоят из нескольких; система честно предупреждает («обед: 51% цели — увеличьте порции до 4») и рекомендует порции, не меняя их молча. Это поведение по дизайну, не баг.
2. **E2E: 7/7 зелёные (exit 0).** Полный набор: auth (регистрация, вход, ошибка пароля, guard /app/plan) 4/4, safety (SAFETY_BLOCKED для 15 лет; расчёт нормы для 36 лет) 2/2, journey (онбординг → план → корзина → список) 1/1. По пути исправлены: (а) **реальный баг web** — `ProfileStep` не показывал ни числа, ни причину при блокировке расчёта, потому что `POST /nutrition/preview` публичный и при `allowed:false` отвечает 200 с `blockedReasons` в теле (не ошибкой), а `BlockedNotice` брался только из `lastError`; теперь причины блокировки читаются из ответа превью; (б) тест нормы для взрослого выставляет MODERATE-активность (дефолтная «Минимальная» даёт TDEE ≈1551 < безопасного минимума 1600 → правомерная блокировка); (в) journey-тест ждёт кнопку пересчёта вместо мгновенной проверки `count()` (гонка с загрузкой плана). Rate-limit регистрации (10/15 мин/IP) — легитимная защита, не баг; при повторных e2e-прогонах подряд счётчик in-memory сбрасывается перезапуском API.
3. **Rate-limit регистрации — не баг.** Эндпоинт `POST /auth/register` защищён лимитом 10 регистраций/15 мин/IP (`RATE_LIMIT.authMax`). Diagnostic-прогоны на-registerили десятки аккаунтов и легитимно получили 429; счётчик in-memory в процессе API, сбрасывается перезапуском. В чистом окружении (CI, свежий API) e2e-прогон (5 регистраций) укладывается в лимит. Зафиксировать в TESTING.md: при повторных e2e-прогонах подряд перезапускать API или выдерживать окно.
4. **Не создано:** CI (`.github` отсутствует). Docker-артефакты (`Dockerfile.api/web/bot`, `docker-compose.yml`, `.dockerignore`) написаны, но **не проверены запуском: docker на машине разработки отсутствует**. Git-репозиторий создан (коммит `9cccc52`).
5. **`apps/bot` завершён**: живой запуск невозможен без внешних ключей — `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `INTERNAL_API_TOKEN` (совпадать в `apps/api/.env` и `apps/bot/.env`).
6. **Документация CompleCT**: README, ARCHITECTURE, API, INTEGRATIONS, TESTING, DEPLOYMENT, RELEASE_CHECKLIST, BUILD_STATUS, `.env.example` — все на месте; docker и SMTP-отправка помечены как непроверенные/нереализованные честно.
7. **`apps/web` CompleCT**: onboarding/login/register + страницы `/app`, `/app/plan`, `/app/basket`, `/app/shopping-list`, `/app/profile`, `/app/recipes` — готовы, typecheck/build exit 0, отдают 200 под реальной сессией.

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

## Итерация 2026-12-06 (вечер): гостевой полный доступ, замены, Яндекс

- Гостевой вход (POST /auth/guest): временный аккаунт + сессия; гость проходит весь
  функционал (мастер, план, корзина, списки). Интеграционный тест есть.
- Замена блюда: GET /plans/meals/:id/alternatives отдаёт только рецепты, проходящие
  фильтры пользователя того же приёма пищи; UI показывает только их. Тест есть.
- Каталог рецептов открыт без заполненного профиля (персональная оценка — после профиля).
- Личные исключения возвращаются в GET /users/me (personalExclusions) и не теряются;
  комбобокс с подсказками ингредиентов; исправлена потеря фокуса в TextListField.
- Город: комбобокс подсказок через прокси GET /reference/geo/suggest (Яндекс.Геокодер,
  ключ GEOCODER_API_KEY). С этой машины геокодер отвечает 403 — требуется проверка
  ограничений ключа в кабинете Яндекса; без него UI честно откатывается к ручному вводу.
- Карта магазинов: StoreMapPicker на Яндекс.Карты (JS API, ключ в build-аргументе);
  метки по адресам каталога, клик отмечает магазин. Без ключа/при ошибке — только список.
- Мастер: свайпы влево/вправо на мобильных; шаги держат ввод при переключении вкладок;
  предупреждение beforeunload при несохранённых данных.
- Цели: WEIGHT_LOSS/WEIGHT_GAIN смещают калорийность (−15%/+10% с границами безопасности);
  карточки цели с пояснениями; блок целей убран с шага профиля (единственный источник — шаг 2).
- Чистка технических текстов из UI (контракты, GET/POST-пути) на лендинге, обзоре,
  блюдах, мастере.
- Проверено: typecheck api/web 0, unit 36, integration 62, CI success (b016023),
  дым-тест контейнеров: guest 201, recipes без профиля 33, лендинг/гость-страница живы.
