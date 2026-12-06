# ARCHITECTURE.md — как устроен NutriWeek

Дата проверки: 2026-12-04 (Asia/Barnaul). Все утверждения ниже взяты из кода репозитория
(указаны файл и строки) или из прогонов, зафиксированных в `BUILD_STATUS.md`. Там, где что-то
не реализовано или не проверено запуском, это написано явно.

Проверено чтением: `packages/shared/src`, `packages/domain/src`, `apps/api/src`, `apps/web`,
`apps/bot`, `packages/api-client`, `apps/api/prisma`, `docker-compose.yml`, `Dockerfile.*`.
Проверено запуском: тесты `@nutriweek/domain`, `@nutriweek/shared`, `@nutriweek/bot`,
`node tools\smoke-plan.mjs` против живого API на `http://127.0.0.1:3001`.

---

## 1. Слои и направление зависимостей

```
packages/shared      — константы, Zod-контракты, деньги, i18n. Зависимость: zod.
packages/domain      — чистые расчёты (без БД, без HTTP, без Nest). Зависимость: @nutriweek/shared.
packages/api-client  — typemap-клиент HTTP для web/бот-проверок. Зависимость: @nutriweek/shared.
apps/api             — NestJS 12 + Prisma 7 + PostgreSQL. Зависимости: shared, domain, prisma.
apps/web             — Next 16 (App Router). Зависимости: api-client, shared.
apps/bot             — Telegraf-бот. Зависимость: shared (HTTP-вызовы API своими средствами).
```

Проверка независимости домена от инфраструктуры: единственные внешние
импорты в `packages/domain/src/**` — `@nutriweek/shared` и `vitest` (в тестовых файлах);
остальные импорты относительные. В `packages/shared/src/**` — только `zod` и `vitest`.
Итог: доменные расчёты можно запускать без БД и без HTTP, что и делают юнит-тесты пакета.

Модули `apps/api` (`apps/api/src/app.module.ts`, строки 40–58): `ConfigModule`, `PrismaModule`,
`SecurityModule`, `SessionModule`, `AuditModule`, `AuthModule`, `HealthModule`, `NutritionModule`,
`ReferenceModule`, `UsersModule`, `CatalogModule`, `RecipesModule`, `PlanningModule`,
`BasketModule`, `ShoppingModule`, `RetailersModule`, `NotificationsModule`, `TelegramModule`,
`AdminModule`. Плюс middleware `requestId` (`main.ts` строки 43–45, заголовок `x-request-id`).

---

## 2. packages/shared — источник констант и контрактов

`packages/shared/src/config/index.ts` — единое место численных правил (никаких копий в apps):

| Константа | Строки | Значение |
| --- | --- | --- |
| `PLAN_DEFAULTS` | 26–37 | `daysCount: 7`, `mealsPerDay: 3`, `maxRepeatSameRecipePerWeek: 2`, `maxCookMinutesPerDay: 120`, `weeklyBudgetKopecks: 600_000` (600 ₽), `defaultRetailerCodes` — все сети |
| `ACTIVITY_FACTORS` | 38–50 | SEDENTARY 1.2, LIGHT 1.375, MODERATE 1.55, HIGH 1.725, ATHLETE 1.9 |
| `TRAINING_ADDENDUM` | 51–67 | LOW 0.05, MODERATE 0.1, HIGH 0.15; `maxTotalFactor: 1.9` |
| `JOB_ACTIVITY_ADDENDUM` | 68–78 | SEDENTARY −0.05, MIXED 0, PHYSICAL +0.1; `minTotalFactor: 1.1` |
| `MACRO_RULES` | 79–98 | `proteinGPerKg: {1.2, 1.6, 1.8, 2.0}`, `minFatSharePct: 25`, `carbShareRangePct: {45, 60}`, `activeBulkMinCarbSharePct: 55`, `bulkCarbGPerKg: {3, 4, 5}`, `cutCarbGPerKg: {2, 2.5}`, `minProteinSharePct: 18` |
| `SAFETY_LIMITS` | 99–112 | adultMinAgeYears 18, ageMax 100, heightCm 120–230, weightKg 35–250 |
| `LEFTOVER_REUSE_VALUE` | 113–124 | `openableBonusKopecks: 400`, `overbuyPenaltyPerHundredKopecks: 2` |
| `PRICE_FRESHNESS` | 125–132 | `defaultStaleAfterHours: 48`, `demoStaleAfterHours: 0`, `warnAfterHours: 24`, `maxUsefulAgeHours: 168` |
| `OPTIMIZER_DEFAULTS` | 133–154 | лимиты перебора и штрафы оптимизатора корзины |
| `RETAILERS` | 155–163 | 4 сети: magnit, yarche, pyaterochka, samokat (коды + `adapterKey`) |
| `SESSION` | 164–171 | `cookieName: 'nw_session'`, `csrfCookieName: 'nw_csrf'`, `csrfHeaderName: 'x-csrf-token'`, `ttlMs` = 14 суток |
| `RATE_LIMIT` | 172–182 | default 120 запросов/мин; auth 10/15 мин; генерация плана 6/мин; bot 30/мин |
| `PRIVACY` | 183–196 | `consentVersion: '2026-12'`, перечень целей обработки |

`packages/shared/src/contracts/index.ts` — Zod-схемы запросов/ответов (одни используются API,
другие — клиентом). `packages/shared/src/money.ts` — работа с копейками (`kopecksToRubString`
и т. п.).

---

## 3. packages/domain — расчётные модули

Файлы (18 не-тестовых): `types.ts`, `index.ts`, `nutrition/target.ts`, `nutrition/safety.ts`,
`planning/plan-builder.ts`, `recipes/filtering.ts`, `recipes/scaling.ts`, `recipes/scoring.ts`,
`basket/demand.ts`, `basket/candidates.ts`, `basket/packing.ts`, `basket/stores.ts`,
`basket/budget.ts`, `basket/engine.ts`, `catalog/freshness.ts`, `units/conversion.ts`,
`internal/canonical.ts`, `testing/fixtures.ts`.

### 3.1 Цель по энергии: `nutrition/target.ts`

Формула Миффлина–Сан Жеора, константы в файле (строки 17–21):
`KCAL_PER_KG_WEIGHT: 10`, `KCAL_PER_CM: 6.25`, `KCAL_PER_YEAR: −5`,
`KCAL_PER_KG_MALE: +5`, `KCAL_PER_KG_FEMALE: −161`.

Порядок расчёта (`computeEnergyTarget`, строки 103–130):

1. базовый BMR по росту/весу/возрасту/полу;
2. суммирование коэффициента активности и надбавок:
   `totalFactor = ACTIVITY_FACTORS[activity] + TRAINING_ADDENDUM[trainingIntensity] + JOB_ACTIVITY_ADDENDUM[jobActivity]`
   (строки 113–121);
3. ограничение диапазона множителя (строки 23–31): минимум `JOB_ACTIVITY_ADDENDUM.minTotalFactor = 1.1`,
   максимум `TRAINING_ADDENDUM.maxTotalFactor = 1.9`; в `meta` пишутся
   `activityFactor`, `trainingAddendum`, `jobAddendum`, `totalFactor`;
4. поправка на цель: DEFBUL 0.85 / CUT 0.9 / MAINTAIN 1 / RECOMP 1 / BULK 1.15
   (строки 148–165), округление до 5 ккал;
5. `notes`: при `age < 18` — «несовершеннолетний: расчёт по взрослой формуле, требуется врач»;
   при беременности/лактации +1500 / +1800 ккал (строки 174–181);
6. при `profile.heightCm === null` цель не рассчитывается, `meta: { missingHeight: true }`
   (строки 193–194).

### 3.2 Макросы и границы безопасности

`MACRO_RULES` применяются в `target.ts` (белок г/кг по цели и активности, доля жиров ≥ 25 %,
углеводы 45–60 %, нижняя граница белка 18 %). Отдельные правила для набора массы:
`activeBulkMinCarbSharePct: 55`, `bulkCarbGPerKg: {3, 4, 5}`, `cutCarbGPerKg: {2, 2.5}`.

`nutrition/safety.ts`:

- `evaluateSafety` (строки 108–123) проверяет возраст (`SAFETY_LIMITS.adultMinAgeYears: 18`,
  `ageMax: 100`), рост 120–230 см, вес 35–250 кг. При выходе за границы — `SafetyVerdict.blocked`
  с `code: 'ADULT_ONLY'` или `'OUT_OF_RANGE'` и русским сообщением.
- Дефицит калорийности намеренно не блокируется: `EnergyDeficitAck` (строки 65–106) —
  пользователь обязан подтвердить согласием `energyDeficitAck` (`confirmedAt`/`consentVersion`),
  иначе API отвечает 412.
- `validateRecipeNutrition` (строки 126–141) и `NutritionEvidence` (строки 55–63) —
  различие `EXACT` / `ESTIMATED` / `UNKNOWN` и требование указывать источник.

### 3.3 Выбор блюд: `planning/plan-builder.ts`

`buildPlan` (строки 85–343):

1. цель домохозяйства = `targetKcal × householdSize` (строки 91–93);
2. доли суточной нормы по слотам `BASE_SLOT_SHARE` (строки 55–59): завтрак 0.25, обед 0.40,
   ужин 0.35, перекус 0.15; активные слоты: 3 приёма — завтрак/обед/ужин, 4 — с перекусом;
3. на каждый слот формируется пул блюд по фильтру `recipes/filtering.ts`,
   оценка `recipes/scoring.ts`, затем `sortScored` (строки 50–53) — сортировка по
   `score` (убывание), затем `cookMinutes`, затем `id` — детерминированный порядок;
4. отбраковка кандидатов (строки 159–199): exceeding `maxRepeatSameRecipePerWeek`
   (с причиной «уже N раз на неделе»), нехватка времени на день
   («требует X мин, осталось Y мин») и верхняя граница порций
   `MAX_RECOMMENDED_SERVINGS = 12` (строка 54); отбракованные попадают в
   `draft.rejectedCandidates` с текстом причины (строки 187–197, 262–273);
5. выбранное блюдо масштабируется до целевых ккал слота: `scaleToTargetKcal`
   (строки 389–405) через `scaleRecipeToGrams`, с ограничением `minServings` (перекус —
   0.5 порции, строки 122–128) и `maxServings = 12`; запись в `draft.meals`
   (строки 246–258) с `targetKcal`, `plannedKcal`, `targetGrams`, `plannedGrams`,
   `coverageRatio`, `approximateNutrition`, `unknownNutritionShare`;
6. агрегаты по дням и неделям (строки 278–341): `nutrition.total`, `nutrition.perServing`
   (`servings = daysCount`, поэтому «на порцию» = «на день рациона»), `energyCoverage`,
   `perPersonPerDay`;
7. `inputChecksum` (строки 348–377) — SHA-256 от профиля, ограничений, предпочтений,
   параметров плана и списка рецептов: одинаковый вход даёт тот же план.

### 3.4 Что пишется в decisionLog

`ReasonCode` — закрытый перечень (21 код), `packages/domain/src/types.ts` строки 329–350:
`CHEAPEST_UNIT_PRICE`, `CHEAPEST_TOTAL_PACKAGE`, `LEFTOVER_REUSE`, `PANTRY_COVERED`,
`AVAILABILITY_RISK`, `STALE_PRICE`, `DEMO_SOURCE`, `ALLERGEN_EXCLUDED`, `COMPOSITION_UNKNOWN`,
`OUT_OF_STOCK_EXCLUDED`, `PREFERENCE_MATCH`, `PREFERRED_RETAILER`, `MIN_ORDER_ADJUSTMENT`,
`DELIVERY_FEE_INCLUDED`, `STORE_COUNT_REDUCED`, `SUBSTITUTED_CHEAPER`, `PACKAGING_OVERBUY`,
`BUDGET_TIGHT`, `APPROXIMATE_UNIT`, `ENERGY_COVERAGE`, `NO_CANDIDATES`.

Записи эмитируются в этих местах (проверено grep по `packages/domain/src`):

| Модуль | Коды |
| --- | --- |
| `planning/plan-builder.ts` 234–244 | `PREFERENCE_MATCH` (на каждое блюдо; в `meta` — оценка, минуты, порции, признак приближённой нутриции); 319–325 `ENERGY_COVERAGE` (subjectId `energy-coverage`) |
| `basket/candidates.ts` | `NO_CANDIDATES` (53, 78, 123), `OUT_OF_STOCK_EXCLUDED` (62), `STALE_PRICE` (70), `ALLERGEN_EXCLUDED` (95), `COMPOSITION_UNKNOWN` (109) |
| `basket/demand.ts` | `APPROXIMATE_UNIT` (88), `PANTRY_COVERED` (184) |
| `basket/engine.ts` | `CHEAPEST_TOTAL_PACKAGE` (257), `PACKAGING_OVERBUY`/`LEFTOVER_REUSE` (267), `SUBSTITUTED_CHEAPER` (277), `AVAILABILITY_RISK` (286), `DEMO_SOURCE` (299), `STALE_PRICE` (308), `BUDGET_TIGHT` (397) |
| `basket/stores.ts` | `MIN_ORDER_ADJUSTMENT` (140), `DELIVERY_FEE_INCLUDED` (150), `STORE_COUNT_REDUCED` (221), `CHEAPEST_TOTAL_PACKAGE` (391) |

Коды `CHEAPEST_UNIT_PRICE` и `PREFERRED_RETAILER` объявлены в `types.ts` (331, 342), но в коде
нигде не эмитируются — это зарезервированные значения, не факт работы механизма.

Как решение хранится: в БД сохраняется не полный лог, а `MealPlan.optimizationMeta.decisionLogSample`
— первые 20 записей (`planning.service.ts` строка 452, поле объявлено 90, читается 265–266).
Там же лежат `idempotencyKey`, `retailerCodes`, `warnings`, `nutrition`, `energyCoverage`,
`perPersonPerDay`, `cookMinutesPerDay`, `rejectedCandidatesCount` и `rejectedCandidatesSample`
(первые 12, строки 438–459). `BasketItem.metaJson` для решений не используется.

### 3.5 Покрытие цели: `energyCoverage`

`energyCoverage = плановая энергия дня / (targetKcal × householdSize)`
(`plan-builder.ts` строки 289–291, округление до 0.01). Норма
`ENERGY_COVERAGE_BAND = { min: 0.85, max: 1.15 }` (строка 60). Вне диапазона — предупреждение
«План покрывает N % целевой калорийности …» и запись `ENERGY_COVERAGE` (304–325).
По каждому слоту с покрытием < 80 % — предупреждение с конкретным числом порций,
но не больше `MAX_RECOMMENDED_SERVINGS = 12` (328–339).

### 3.6 Корзина: demand → кандидаты → упаковка → сети → бюджет

1. `basket/demand.ts` `deriveDemand`: из блюд плана и расходных коэффициентов (`GRAMS_PER_SERVING`,
   строки 11–34) формируется спрос по ингредиентам; запасы пользователя (`UserPantryItem`)
   вычитаются и дают `source: 'PANTRY'` с решением `PANTRY_COVERED` (174–193);
   без точной массы единицы (`Ingredient.unitMassGrams`) спрос помечается `approximate: true`
   и получает `APPROXIMATE_UNIT` (85–97).
2. `basket/candidates.ts` `filterCandidates` (42–130): отсев по выбранной сети,
   `OUT_OF_STOCK`, непригодной свежести цены, отсутствующей массе упаковки, аллергенам
   (`blockedAllergenCodes`), при `nutritionKnown: false` и `allergensKnown: false` —
   `COMPOSITION_UNKNOWN`.
3. `basket/packing.ts`: выбор упаковки, сравнение «цена за 100 г» и «цена всей упаковки»,
   переполнение упаковки против будущей потребности → `PACKAGING_OVERBUY` или `LEFTOVER_REUSE`
   (значения штрафа — `LEFTOVER_REUSE_VALUE` в shared).
4. `basket/stores.ts`: распределение по сетям и магазинам, условия сети
   (`Retailer.deliveryFeeKopecks`, `Retailer.minOrderKopecks`, `deliveryAvailable`) →
   решения `MIN_ORDER_ADJUSTMENT`, `DELIVERY_FEE_INCLUDED`, `STORE_COUNT_REDUCED`;
   в расчёте используется минимальный заказ, если сумма корзины сети ниже него
   (пример из сида: Магнит 50000, Пятёрочка 40000, Ярче 30000 копеек).
5. `basket/budget.ts` + `basket/engine.ts` `buildBasket`: итог в копейках, статус
   достижимости (`INFEASIBLE`, `OK`), `BUDGET_TIGHT`, `remediations` — что сделать
   (уменьшить порции/поднять бюджет), `unmetDemand` — что не покрыто.
6. Все суммы в системе целые копейки (`Int` в `ProductPrice.priceKopecks`,
   `MealPlan.budgetKopecks`, `ShoppingBasket.totalKopecks`); рубли — только форматирование
   (`packages/shared/src/money.ts`).

### 3.7 Свежесть цены

`catalog/freshness.ts` (44–90): `FRESH` → `WARN` (возраст > `warnAfterHours` = 24 ч) →
`STALE` (возраст > `staleAfterHours`, по умолчанию 48 ч, для демо 0 ч) → `UNUSABLE`
(возраст > `maxUsefulAgeHours` = 168 ч). `usable: false` означает, что кандидат
исключается из расчёта (`candidates.ts` 68–72), `STALE/WARN` остаются в расчёте,
но помечаются. Для демо-каталога метка текстовая: «Демо-цена …» (92–104).

---

## 4. apps/api — как обслуживается запрос

- `main.ts`: `helmet`, CORS со списком origin'ов, `useGlobalPipes(ZodValidationPipe)`,
  `useGlobalFilters(ApiExceptionFilter)`, swagger на `/docs`, `enableShutdownHooks`,
  порт из `process.env.API_PORT` (по умолчанию 3001).
- Порядок глобальных guard'ов (`app.module.ts` 60–65): `RateLimitGuard` → `SessionGuard` →
  `CsrfGuard` → `RolesGuard`.
- Сессия: кука `nw_session` (httpOnly) + `nw_csrf`, выдача токенов в
  `common/auth/session.ts`, TTL из `SESSION.ttlMs`.
- CSRF: сверка заголовка `x-csrf-token` с кукой `nw_csrf` для всех не-GET запросов
  (`common/auth/csrf.guard.ts`, 23–66), 403 `FORBIDDEN` при несовпадении.
- Rate limit: in-memory счётчик в `RateLimitGuard` (59), ключ «метод+путь+субъект»,
 Redis не используется (в коде нет клиента Redis). Лимиты — `RATE_LIMIT` из shared.
- Роли: `@Roles('ADMIN')` + `RolesGuard`; роль `USER` получает 403 на админские маршруты
  (подтверждено живым прогоном: `POST /retailers/sync`, `GET /admin/stats` → 403).
- Ошибки: `common/errors/app-error.ts` — закрытый набор `AppErrorCode`
  (строки 5–15): `VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`,
  `PRECONDITION_FAILED`, `RATE_LIMITED`, `SAFETY_BLOCKED`, `INTEGRATION_UNAVAILABLE`,
  `INTERNAL_ERROR`; тело `{ error: { code, message, requestId?, requiredEnv? } }`.
  `SAFETY_BLOCKED` — HTTP 409 (`safetyBlocked`, строки 54–55);
  `INTEGRATION_UNAVAILABLE` — 503 с `requiredEnv`.

---

## 5. apps/web

Next 16 (App Router), маршруты: `/`, `/login`, `/register`, `/onboarding`
(шаги: `profile-step`, `preferences-step`, `restrictions-step`, `organization-step`,
`budget-step`, `confirm-step`). `next.config.ts` (1–29) содержит rewrite
`/api/v1/:path* → http://127.0.0.1:3001/api/v1/:path*`, поэтому браузер ходит в тот же origin
и куки `nw_session`/`nw_csrf` остаются first-party. `src/lib/server-api.ts` (39) пересылает
куки серверного компонента в API и берёт CSRF-токен из куки `nw_csrf`.
Тестов в пакете нет (`vitest.config.ts` с `include: src/**/*.test.ts`, файлов с таким
именем в `apps/web/src` нет; запуск даёт «No test files found»).

## 6. apps/bot

Файлы: `main.ts` (99 строк), `config.ts` (162), `bot.ts` (243), `api.ts` (264) плюс 4 теста.
Бот обращается к API только через внутренние эндпоинты
`POST /api/v1/telegram/internal/link` и `GET /api/v1/telegram/internal/by-telegram/:telegramUserId`
с заголовком `x-internal-token` (`api.ts` строки 249, 261). Публичный пользовательский
`GET /telegram/status` боту недоступен — он требует сессии пользователя
(`bot.ts` строка 180 это прямо объясняет в тексте подсказки). Требуются переменные
`TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `INTERNAL_API_TOKEN`, `API_BASE_URL`;
без них бот не стартует и честно сообщает, что интеграция недоступна
(подтверждено прогоном `node apps\bot\dist\main.js`: exit 1 без сетевых обращений).

## 7. packages/api-client

`packages/api-client/src`: `client.ts` (типизированные методы), `http.ts` (fetch + CSRF-повтор
после 403, обработка `AppErrorBody`), `dto.ts` (типы ответов), `api-error.ts`.
Тест `client.test.ts` (16 тестов) существует; этим процессом не запускался — пакет находится
в зоне параллельной доработки веб-клиента.

---

## 8. Модель данных Prisma

`apps/api/prisma/schema.prisma` (1080 строк): **48 моделей** и **22 enum**
(подсчёт `Select-String -Pattern '^model '` / `'^enum '`).
Важно: отдельной таблицы «энергетическая цель» нет. Цель считается на лету
(`computeEnergyTarget`) из `UserProfile`, а в плане сохраняется как JSON в
`MealPlan.optimizationMeta` (`nutrition`, `energyCoverage`, `perPersonPerDay`).

### 8.1 Основные связи

```
User 1─1 UserProfile (userId @unique)
User 1─n UserDietaryRestriction, UserIngredientPreference, UserExclusion, UserPantryItem,
     1─n UserRetailerStorePreference, UserConsentRecord, Session, AuditLog, TelegramLink
Unit 1─n Ingredient (Ingredient.defaultUnitId)
Unit 1─n RecipeIngredient, RetailerProduct
Ingredient 1─1 IngredientNutrition (@id: ingredientId)
Ingredient 1─n IngredientAllergen (@@id [ingredientId, allergenCode])
Ingredient 1─n IngredientProductLink → RetailerProduct
Ingredient 1─n RecipeIngredient (@@id [recipeId, ingredientId])
Recipe 1─n RecipeIngredient, RecipeSubstitution (from/to Ingredient), RecipeTag → Tag
Recipe 1─n MealPlanMeal, MealSubstitution
Retailer 1─n RetailerStore (@@unique [retailerId, externalStoreId]),
         1─n RetailerProduct (@@unique [retailerId, externalProductId]),
         1─n ProductPrice (@@index [productId, fetchedAt]),
         1─n CatalogSyncRun
MealPlan 1─n MealPlanDay (@@unique [mealPlanId, dayIndex]),
         1─n MealPlanMeal (@@unique [mealPlanId, dayIndex, mealType])
MealPlan 1─n ShoppingBasket (status BasketStatus COMPUTED|INFEASIBLE|STALE) 1─n BasketItem
MealPlan 1─1 ShoppingList (@@unique [mealPlanId, storeId]) 1─n ShoppingListItem
ShoppingListItem 1─n ShoppingListItemReservation (@@unique [shoppingItemId, retailerStoreId])
BackgroundJob (JobKind, JobStatus) — таблица есть, но записи никто не создаёт (см. INTEGRATIONS.md)
Notification (NotificationKind), AuditLog (userId? + action + entity + entityId + metaJson)
```

### 8.2 Ключевые поля

- `Ingredient.unitMassGrams Decimal(10,3)?` — масса одной единицы измерения; без неё спрос
  считается приближённо и помечается `APPROXIMATE_UNIT`.
- `ProductPrice`: `priceKopecks Int`, `staleAfterHours Int @default(48)`, `fetchedAt`,
  `isCurrent` — носитель правила свежести на уровне строки цены.
- `Retailer`: `providerKind` (`DEMO` по умолчанию), `requiresApiKey`, `deliveryFeeKopecks`,
  `minOrderKopecks`, `deliveryAvailable`, `isActive`, `lastSyncAt`, `syncStatus`.
- `RetailerProduct`: `compositionKnown`, `nutritionKnown`, `allergensKnown`,
  `sourceType @default(DEMO)`, `confidence` (enum `Confidence`).
- `MealPlan`: `status` (DRAFT/ACTIVE/…), `startDate`, `daysCount`, `householdSize`,
  `budgetKopecks`, `usesDemoCatalog`, `inputChecksum`, `optimizationMeta Json`
  (в нём `decisionLogSample`, `energyCoverage`, `warnings`).

### 8.3 Миграции

`apps/api/prisma/migrations/` — 4 миграции, применяются строго в этом порядке:

1. `20261203225452_init` — базовая схема;
2. `20261204014715_user_ingredient_and_store_prefs` — `user_ingredient_preferences`,
   `user_retailer_store_preferences`;
3. `20261204020151_user_personal_exclusions` — `user_exclusions` + enum `ExclusionKind`;
4. `20261204093324_ingredient_unit_mass` — `ALTER TABLE "ingredients" ADD COLUMN "unitMassGrams" DECIMAL(10,3);`
   (файл `migration.sql`, 1 строка).

Миграция 4 обязательна для корректного спроса: без колонки `unitMassGrams`
`deriveDemand` не может перевести «штука» в граммы и пометит спрос как приближённый.

---

## 9. Границы безопасности

| Граница | Как реализована | Где |
| --- | --- | --- |
| Аутентификация | кука `nw_session` (httpOnly, sameSite lax) + таблица `Session` с `expiresAt`, `revokedAt`; роли `USER`/`ADMIN` | `SESSION` в shared, `common/auth/session.ts`, `SessionGuard` |
| CSRF | парная кука `nw_csrf` (не httpOnly) + заголовок `x-csrf-token`, сверка для всех небезопасных методов | `common/auth/csrf.guard.ts` 23–66 |
| Rate limit | in-memory, разные окна для auth (10/15 мин), генерации плана (6/мин), biasa (120/мин) | `RateLimitGuard` 59 |
| Возрастные и антропометрические ограничения | `SAFETY_LIMITS` → `SafetyVerdict.blocked` → HTTP 409 `SAFETY_BLOCKED` | `nutrition/safety.ts` 108–123, `app-error.ts` 54–55 |
| Дефицит калорийности | требуется `energyDeficitAck.confirmedAt` → иначе 412 `PRECONDITION_FAILED` | `safety.ts` 65–106 |
| Аллергены и личные исключения | `blockedAllergenCodes` из `UserDietaryRestriction`/`UserExclusion` → candidate отвергается | `basket/candidates.ts` 85–110 |
| Неизвестный состав | `nutritionKnown/allergensKnown: false` → `COMPOSITION_UNKNOWN`, товар не используется как безопасный | `candidates.ts` 103–110 |
| Роль USER против админских операций | `@Roles('ADMIN')` + `RolesGuard` | `retailers.controller.ts`, `admin.controller.ts` |
| Аудит | запись `AuditLog` на auth-операции, синхронизации, импорт каталога | `common/audit/audit.service.ts` |

Что в безопасности не реализовано: RefreshToken/PKCE, 2FA, ограничение числа активных
сессий, хеширование пароля кроме Argon2 (альтернатив нет), rate limit на уровне Redis,
выход из всех устройств по идентификатору устройства, шифрование токенов в базе.
Сессия хранится как токен в куке и его след в `Session` (не зашифрован).

---

## 10. Чего в текущей архитектуре нет

- Фоновый воркер: `BackgroundJob` описан в схеме (enum `JobKind`, `JobStatus`),
  `BACKGROUND_WORKER_ENABLED` объявлен в `apps/api/src/common/config/env.ts` (60), но
  ни один модуль эту переменную не читает и ни один модуль не создаёт запись в
  `backgroundJob` (проверено grep по `apps/api/src/modules`). Реально работают только
  `CatalogSyncRun` (пишется в `catalog.service.ts` 331/466/480/586 и `retailers.service.ts`
  95/111/162/169).
- Очереди, планировщик, отложенные задачи, retry-механизм.
- Redis (кэш, распределённый rate limit) — клиента в коде нет.
- Почтовый транспорт (SMTP) — см. `INTEGRATIONS.md`.
- Адаптеры торговых сетей — см. `INTEGRATIONS.md`.
- e2e-пакет `@nutriweek/e2e` — в `pnpm-workspace.yaml` есть glob `e2e`, в
  `package.json` скрипт `test:e2e`, но каталога `e2e` и пакета нет:
  `pnpm.cmd run test:e2e` → `No projects matched the filters` (exit 1).
