# NutriWeek

Планирование здорового питания на неделю и оптимизация продуктовой корзины: рацион строится по рассчитанной норме энергии, а покупка — по реальным правилам сетей (упаковки, минимальная сумма заказа, доставка) и недельному бюджету.

Продуктовые решения, которые определяют поведение системы:

- Приложение **не назначает** дефицит или профицит калорий. Оно считает норму (Mifflin–St Jeor + коэффициент активности) и планирует рацион вокруг неё. При признаках риска (возраст младше 18, беременность, хронические заболевания, расстройства пищевого поведения) расчёт цели блокируется с кодом `SAFETY_BLOCKED`.
- Планировщик рациона **не подменяет решения пользователя**: порции не меняются молча. Если рацион не покрывает норму, план возвращает число `energyCoverage`, средние КБЖУ на человека в сутки и предупреждения с конкретными рекомендациями по порциям.
- Цены и каталоги сетей **не выдаются за реальные без пометки**: там, где нет официального доступа, данные помечены `usesDemoCatalog: true` и `confidence: ESTIMATED`, а живые интеграции отключены (`RETAILER_SYNC_ENABLED=false`).

## Статус

Текущий статус и подтверждённые проверки: **BUILD_STATUS.md**. Кратко: API, домен и контракты работают и покрыты тестами; веб-клиент, Telegram-бот, e2e и контейнеризация достраиваются. Внешние интеграции (каталоги сетей, SMTP, Telegram) не подключены — это блокеры, они задокументированы, а не имитированы.

## Быстрый запуск (без Docker)

Требуется: Node.js ≥ 22, pnpm 10, локальный PostgreSQL 17.

```powershell
# 1. Зависимости и сборки workspace-пакетов
pnpm.cmd install
pnpm.cmd --filter @nutriweek/shared build
pnpm.cmd --filter @nutriweek/domain build
pnpm.cmd --filter @nutriweek/api-client build

# 2. Окружение API
Copy-Item .env.example apps\api\.env       # затем заполнить SESSION_SECRET и DATABASE_URL
Set-Location apps\api
node .\node_modules\prisma\build\index.js migrate deploy
pnpm.cmd run db:seed                        # справочники, 86 ингредиентов, 33 рецепта, демо-каталог 4 сетей
pnpm.cmd dev                                # http://127.0.0.1:3001/api/v1, Swagger: /docs

# 3. Веб (в другом окне)
Set-Location ..\..\apps\web
Set-Content -Path .env.local -Value "API_ORIGIN=http://localhost:3001`nAPI_INTERNAL_BASE_URL=http://localhost:3001/api/v1"
pnpm.cmd dev                                # http://127.0.0.1:3000
```

Аккаунт: сид создаёт только справочники, рецепты и демо-каталог сетей — **учётных записей он не создаёт**. Зарегистрируйтесь через `http://127.0.0.1:3000/register` или напрямую:

```powershell
curl.exe -X POST http://127.0.0.1:3001/api/v1/auth/register -H "content-type: application/json" `
  -d '{\"email\":\"me@example.com\",\"password\":\"strong-demo-password\",\"displayName\":\"Марина\",\"consentAccepted\":true}'
```

Роль ADMIN выдаётся только через изменение в БД (`UPDATE "users" SET role = 'ADMIN' WHERE email = '...'`) — для проверки админ-маршрутов `/admin/*`.

## Проверка работоспособности

```powershell
node tools\smoke-plan.mjs        # сквозной сценарий через HTTP: регистрация → онбординг → рацион → корзина → список → logout
pnpm.cmd --filter @nutriweek/domain test
pnpm.cmd --filter @nutriweek/shared test
Set-Location apps\api; pnpm.cmd run test; pnpm.cmd run test:integration
```

Ожидаемый результат смоука: `SMOKE PLAN: OK (0 unexpected statuses)`.

## Структура

```
apps/web        Next.js App Router: сессия, онбординг, рацион, корзина, список покупок, профиль
apps/api        NestJS + Prisma: REST /api/v1, Swagger, аудит решений, фоновые задачи
apps/bot        Telegraf-бот: привязка аккаунта по /start <code>, статус рациона, список покупок
packages/domain планировщик рациона, корзина и оптимизация покупки, расчёт КБЖУ — чистые функции без БД
packages/shared контракты Zod, справочники, enum-значения — один источник правил для web, api и bot
packages/api-client типизированный HTTP-клиент (один для браузера и серверных компонентов)
tools/          смоук-скрипт и вспомогательные утилиты
API.md, ARCHITECTURE.md, INTEGRATIONS.md, TESTING.md, DEPLOYMENT.md,
RELEASE_CHECKLIST.md, BUILD_STATUS.md   документация в корне репозитория
```

## Документация

| Файл | О чём |
| --- | --- |
| `API.md` | Все маршруты, коды ошибок, форматы ответов, примеры |
| `ARCHITECTURE.md` | Слои, границы модулей, как считаются калории и корзина |
| `INTEGRATIONS.md` | Контракт `RetailerProvider`, состояние по каждой сети, Telegram, SMTP, импорт CSV |
| `TESTING.md` | Что и как тестировать, как запустить, что покрыто |
| `DEPLOYMENT.md` | Локальный запуск, Docker Compose, production-требования |
| `RELEASE_CHECKLIST.md` | Условия выпуска и открытые пункт |
| `BUILD_STATUS.md` | Фактическое состояние: что проверено, что сломано, что заблокировано |

## Что сознательно не сделано

- Нет доступа к официальным API Магнита, «Ярче», «Пятёрочки», «Самокат»: работает DEMO-каталог с маркировкой и импорт пользовательских прайсов (`POST /catalog/import`).
- Нет SMTP: восстановление пароля не отправляет письмо (`POST /auth/password/reset` → 404).
- Telegram-бот не поднят: нужны `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `INTERNAL_API_TOKEN`.
- Пищевая ценность ингредиентов не сверена с верифицированными базами (USDA, таблицы ГКУ): 95 значений `EXACT` из этикеток, остальные `ESTIMATED`.
- Redis не подключён: кэш — in-memory в процессе API.
# Обновление интерфейса и библиотеки

Как устроены загрузка рецептов, источники БЖУ и выбор магазина: [FOOD_DATA.md](FOOD_DATA.md).
