# API.md — REST API NutriWeek

База: `http://127.0.0.1:3001/api/v1`. Swagger: `http://127.0.0.1:3001/docs`.
Формат списка ниже совпадает с фактической таблицей маршрутов, которую выводит Nest при старте (`pnpm.cmd dev` в `apps/api`).

## Соглашения

- **Валюта** — копейки во всех integer-полях (`budgetKopecks`, `totalKopecks`). Локаль `ru-RU`, часовой пояс `Europe/Moscow`.
- **Аутентификация** — cookie `nw_session` (HttpOnly, SameSite=Lax). Изменение данных требует заголовка `x-csrf-token`, сверяемого с cookie `nw_csrf`. Получить пару cookie: `GET /auth/csrf` или любой успешный `POST /auth/login|register`.
- **CSRF-исключения**: `GET`-запросы и публичные маршруты (`/auth/register`, `/auth/login`, `/health`, `/reference/*`).
- **Ошибки** — единый вид:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "...", "requestId": "..." } }
  ```
  Коды: `VALIDATION_ERROR` (400/422), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `PRECONDITION_FAILED` (412), `SAFETY_BLOCKED` (422), `RATE_LIMITED` (429), `INTEGRATION_UNAVAILABLE` (503), `INTERNAL_ERROR` (500).
  `SAFETY_BLOCKED` — блокировка по медицинским ограничениям (несовершеннолетний, беременность, хронические заболевания, РПП): приложение не рассчитывает дефицит/профицит калорий.
  `INTEGRATION_UNAVAILABLE` — внешняя интеграция не настроена; в ответе есть `meta.requiredEnv` со списком недостающих переменных.
- **Идентификация запроса**: заголовок `x-request-id` (пробрасывается в ответ и в аудит-записи).
- **Важно про форму ответа**: `GET /auth/sessions` и `GET /notifications` возвращают **голый JSON-массив**, а не объект `{ items: [...] }`.
- Демо-данные помечаются явно: `usesDemoCatalog: true`, `confidence: "ESTIMATED"`, причина `DEMO_SOURCE`.

## Health

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/health` | Живость процесса, версия, flags: `demoCatalogAllowed`, `retailerSyncEnabled` |
| GET | `/health/ready` | Проверка подключения к PostgreSQL (SELECT 1) |

## Аутентификация и сессии

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/auth/csrf` | Выдаёт `nw_csrf` и возвращает `csrfToken` для заголовка |
| POST | `/auth/register` | `{ email, password (≥10), displayName, consentAccepted: true }` → 201, создаёт пользователя и сессию |
| POST | `/auth/login` | `{ email, password }` → 200 |
| POST | `/auth/logout` | 204, инвалидирует текущую сессию |
| GET | `/auth/session` | Текущий пользователь, `onboardingCompleted`, роль |
| GET | `/auth/sessions` | Массив активных сессий (голый массив) |
| DELETE | `/auth/sessions/:id` | Закрыть конкретную сессию |
| POST | `/auth/password/change` | `{ currentPassword, newPassword }` |
| POST | `/auth/password/reset` | 404, если SMTP не настроен (`SMTP_HOST`, `MAIL_FROM`); иначе создаёт токен восстановления и уведомление |

## Пользователь, профиль, кладовка

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/users/me` | Профиль + параметры питания |
| PATCH | `/users/me` | Частичное обновление профиля |
| PUT | `/users/me/profile` | Полный профиль: пол, дата рождения, рост, вес, активность, ограничения |
| PUT | `/users/me/preferences` | Предпочтения: слоты, нелюбимые продукты, оборудование, дни |
| PUT | `/users/me/restrictions` | Ограничения: вегетарианство, халяль, аллергии, исключения ингредиентов |
| PUT | `/users/me/organization` | Домохозяйство: `householdSize`, распределение приёмов |
| PUT | `/users/me/budget-retailers` | Недельный бюджет (копейки) и разрешённые сети |
| POST | `/users/me/onboarding/complete` | Отмечает онбординг завершённым |
| GET/POST | `/users/me/pantry` | Кладовка: список / добавить позицию |
| PATCH/DELETE | `/users/me/pantry/:id` | Обновить / удалить позицию кладовки |
| PATCH | `/users/me/weight` | Запись динамики веса |
| GET | `/users/me/export` | Выгрузка всех данных пользователя (JSON) |

## Питание и справочники

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/nutrition/targets` | Расчётная цель: BMR (Mifflin–St Jeor), TDEE, КБЖУ; при опасных входных данных — `SAFETY_BLOCKED` |
| POST | `/nutrition/preview` | Предпросмотр цели по внесённым данным (до сохранения профиля) |
| GET | `/nutrition/rules` | Применимые правила и ограничения (текстовые основания) |
| GET | `/reference/enums` | Значения enum-полей для форм |
| GET | `/reference/allergens`, `/reference/restrictions`, `/reference/units`, `/reference/equipment`, `/reference/tags` | Справочники |
| GET | `/reference/ingredients` | Ингредиенты с пищевой ценностью и `confidence` |

## Каталог и рецепты

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/catalog/retailers` | Сети с флагом наличия адаптера и `demo` |
| GET | `/catalog/stores` | Магазины/дарксторы сети |
| GET | `/catalog/products` | Поиск товаров (фильтры: сеть, категория, цена, наличие) |
| GET | `/catalog/products/:id` | Товар, цены по сетям, актуальность цены |
| POST | `/catalog/import` | Импорт CSV/JSON прайса пользователя (официального API сетей нет) |
| GET | `/catalog/sync-runs` | Журнал загрузок каталога |
| GET | `/recipes` | Поиск рецептов: `query`, `tags`, `maxCookMinutes`, `slots`, пагинация |
| GET | `/recipes/:slug` | Рецепт: ингредиенты, массы, КБЖУ на порцию, шаги, `decisionLog` |
| GET | `/recipes/:slug/substitutions` | Допустимые замены ингредиентов |
| GET | `/recipes/favourites` | Избранные рецепты |
| POST/DELETE | `/recipes/:slug/favourite` | Добавить/убрать из избранного |
| POST/DELETE | `/recipes/:slug/exclude` | Исключить/вернуть рецепт из планирования |

## Планирование рациона

| Метод | Путь | Описание |
| --- | --- | --- |
| POST | `/plans/generate` | Генерация плана. `{ daysCount (1–14), householdSize (1–6), budgetKopecks, maxCookMinutesPerMeal, slots, usePantry }` → 201 |
| GET | `/plans/current` | Активный план пользователя |
| GET | `/plans/:planId` | План с днями, приёмами, KБЖУ и объяснениями |
| POST | `/plans/meals/replace` | Заменить блюдо другим рецептом |
| POST | `/plans/meals/servings` | Изменить число порций (1–12) |
| POST | `/plans/meals/exclude` | Исключить приём из плана |
| POST | `/plans/meals/substitute` | Замена ингредиента блюда |
| POST | `/plans/:planId/archive` | В архив |

Ответ плана (`GET /plans/:planId`) содержит, помимо дней и приёмов:

- `nutrition.total`, `nutrition.perServing` — **`perServing` в aggregate-ответе означает среднее на день рациона** (в `meta.nutrition.servings` лежит число дней);
- `energyCoverage` — отношение плановой энергии к целевой на домохозяйство (`null`, если цель не рассчитана);
- `perPersonPerDay` — средние КБЖУ на человека в сутки;
- `warnings[]` — текстовые предупреждения, в том числе:
  `План покрывает 17% целевой калорийности: 764 ккал в сутки на домохозяйство из 2 человек при расчётной цели 4468 ккал. Порции автоматически не менялись: увеличьте порции в редакторе плана или добавьте перекус.`
  и по слотам: `обед: 261 ккал в сутки на домохозяйство вместо 1787 ккал (15% цели) — увеличьте порции до 12 или выберите более сытное блюдо.`
- `decisionLog[]` — записи решений планировщика (`subjectType: 'plan' | 'meal'`, `code`: `ENERGY_COVERAGE`, `APPROXIMATE_UNIT`, `PREFERENCE_PENALTY`, `SLICE_FALLBACK` и др.).

Порог предупреждения о калорийности: `energyCoverage` вне диапазона 0.85–1.15. Планировщик **не изменяет порции автоматически** — изменение порций делает пользователь через `/plans/meals/servings`.

## Корзина и оптимизация покупки

| Метод | Путь | Описание |
| --- | --- | --- |
| POST | `/baskets/recalc` | Пересчитать корзину по активному плану → 201 |
| GET | `/baskets/latest/:planId` | Последняя корзина плана |
| GET | `/baskets/:basketId` | Корзина: позиции, сети, доставка, рекомендации |

Поля: `totalKopecks`, `productsKopecks`, `deliveryKopecks`, `budgetKopecks`, `isFeasible`, `usesDemoCatalog`, `status` (`FRESH` / `STALE` / `INFEASIBLE`), `energyCoverage`, `perPersonPerDay`, `remediations[]` (текстовые способы уложиться в бюджет: «уменьшить порции примерно на 22 %», «поднять недельный бюджет минимум на 1621 ₽»).
Стоимость считается с учётом упаковок (`quantityPackages`), минимальной суммы заказа сети и доставки; при несовпадении цены в кэше и в прайсе позиция считается устаревшей (`STALE`).

## Список покупок

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/shopping-lists` | Списки пользователя |
| GET | `/shopping-lists/:listId` | Список, сгруппированный по сетям |
| PATCH | `/shopping-lists/items/:itemId` | `{ isChecked? , isExcluded?, quantityPackages? }` — минимум одно изменение; `itemId` в теле опционален, при несовпадении с URL → 422 |
| POST | `/shopping-lists/items/:itemId/product` | Заменить товар позиции (`productId` обязателен) |
| POST | `/shopping-lists/:listId/close` | Закрыть список |

## Магазины, Telegram, уведомления, админ

| Метод | Путь | Описание |
| --- | --- | --- |
| GET | `/retailers` | Сети, адаптеры, актуальность данных |
| POST | `/retailers/sync` | Только ADMIN. Без `RETAILER_SYNC_ENABLED` и ключей — 403/503 с объяснением |
| GET | `/retailers/sync-runs` | Журнал синхронизаций |
| POST | `/telegram/link-code` | Код привязки аккаунта. Без `TELEGRAM_BOT_TOKEN`/`TELEGRAM_BOT_USERNAME` → 503 `INTEGRATION_UNAVAILABLE` |
| GET | `/telegram/status` | Статус привязки и `botConfigured` |
| DELETE | `/telegram/link` | Отвязать Telegram |
| POST | `/telegram/internal/link` | Только для бота, заголовок `x-internal-token`; без `INTERNAL_API_TOKEN` → 503 |
| GET | `/telegram/internal/by-telegram/:telegramUserId` | Внутренний поиск пользователя бота |
| GET | `/notifications` | Массив уведомлений (голый массив) |
| POST | `/notifications/:id/read`, `/notifications/read-all` | Отметить прочитанными |
| GET | `/admin/stats`, `/admin/users`, `/admin/users/:userId`, `/admin/jobs`, `/admin/audit` | Только ADMIN (USER → 403) |

## Пример сквозного сценария (curl-подобно)

```
POST /auth/register        { email, password, displayName, consentAccepted: true }   -> 201, cookie nw_session + nw_csrf
GET  /auth/csrf                                                                     -> csrfToken
PUT  /users/me/profile       (пол, дата рождения, рост, вес, активность)             -> 200 (цель kcalTarget)
PUT  /users/me/organization  { householdSize: 2 }                                     -> 200
PUT  /users/me/budget-retailers { budgetKopecks: 600000, retailerCodes: [...] }      -> 200
POST /users/me/onboarding/complete                                                   -> 201
POST /plans/generate         { daysCount: 7, householdSize: 2, maxCookMinutesPerMeal: 90 } -> 201
POST /baskets/recalc                                                                -> 201 (INFEASIBLE при 7620.70 ₽ против 6000 ₽)
GET  /shopping-lists/:listId                                                         -> 200 (52 позиции, 4 сети)
PATCH /shopping-lists/items/:itemId { quantityPackages: 2 }                         -> 200, корзина -> STALE
```

Воспроизвести весь сценарий автоматически: `node tools\smoke-plan.mjs` (ожидание `SMOKE PLAN: OK (0 unexpected statuses)`).
