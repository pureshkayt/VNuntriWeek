# NutriWeek — внешние интеграции

Дата актуальности: 06.12.2026. Все утверждения опираются на прочитанный код (пути указаны)
и зафиксированные прогоны от 06.12.2026 (см. BUILD_STATUS.md).

Имена переменных окружения взяты ТОЛЬКО из `apps/api/src/common/config/env.ts` (zod-схема `envSchema`)
и, для бота, из `apps/bot/src/config.ts`.

---

## 1. Каталоги розничных сетей (Магнит, Ярче, Пятёрочка, Самокат)

**Статус: НЕ ПОДКЛЮЧЕНО (внешний блокер).**

- У сетей нет публичного API с выданными нам ключами доступа. Официального доступа к
  каталогам Магнит/Ярче/Пятёрочка/Самокат нет — зафиксированный внешний блокер.
- Контракт адаптера определён: интерфейс `RetailerProvider` (`apps/api/src/modules/retailers/retailers.service.ts`):
  `adapterKey`, `isConfigured()`, `fetchCatalog(city?)`. Реестр адаптеров в `RetailersService`
  **намеренно пуст** (`private readonly providers: RetailerProvider[] = []`) — это задокументированный
  блокер, а не имитация: реальные цены не «дорисовываются».

### Как система ведёт себя сейчас (фактические коды)

- `POST /api/v1/retailers/sync` (роль ADMIN): **503 INTEGRATION_UNAVAILABLE** с текстом причины
  («Адаптер … не реализован / не настроен», либо «Синхронизация отключена: RETAILER_SYNC_ENABLED=false»)
  и полем `requiredEnv: ['RETAILER_SYNC_ENABLED', 'RETAILER_<ADAPTER>_API_KEY']`. Отказ фиксируется
  записью `CatalogSyncRun` со статусом FAILED (код: `retailers.service.ts`, метод `sync`).
- Для роли USER тот же вызов — **403** (подтверждено смоуком 06.12.2026).
- `GET /api/v1/retailers` возвращает честное состояние адаптеров (`adapterConfigured: false`)
  и `syncEnabled: false` по умолчанию.
- Корзина работает на DEMO-каталоге с явной маркировкой: в ответе пересчёта корзины
  `usesDemoCatalog: true`, у цен `sourceType=DEMO`, `confidence=ESTIMATED`. Это подтверждено
  смоуком 06.12.2026 (52 позиции, 4 сети, ~7600 ₽ при бюджете 6000 ₽ → INFEASIBLE + рекомендации).

### Переменные окружения (только из env.ts)

| Переменная | Значение по умолчанию | Назначение |
|---|---|---|
| `RETAILER_SYNC_ENABLED` | `false` | Общий выключатель синхронизации |
| `MAGNIT_API_KEY` | не задана | Ключ Магнита (кодом пока никуда не применяется: адаптеров нет) |
| `YARCHE_API_KEY` | не задана | Ключ Ярче |
| `PYATEROCHEKKA_API_KEY` | не задана | Ключ Пятёрочки (написание — как в env.ts) |
| `SAMOKAT_API_KEY` | не задана | Ключ Самоката |
| `ALLOW_DEMO_CATALOG` | `true` | Разрешить демо-каталог с маркировкой |

### Путь включения

1. Получить официальный доступ/ключи к API сетей.
2. Реализовать адаптеры `RetailerProvider` и добавить их в реестр `RetailersService` (сейчас пуст).
3. Выставить `RETAILER_SYNC_ENABLED=true`, задать ключи, поднять `TRUST_PROXY`/`DATABASE_SSL` по production-чек-листу.

### Временный рабочий путь: импорт прайса (работает сегодня)

Реальные цены загружаются импортом `POST /api/v1/catalog/import` (роль ADMIN; код:
`apps/api/src/modules/catalog/catalog.service.ts`):

- Формат: `format=CSV|JSON`, файл — `dataBase64` (base64, UTF-8, BOM снимается) либо готовые
  строки в `rows`. CSV с кавычками и экранированными `""` разбирается собственным парсером.
- Распознаваемые заголовки CSV (CSV_HEADER_ALIASES, регистр не важен):
  - артикул: `id`, `externalid`, `externalproductid`, `артикул`, `sku`
  - название: `name`, `title`, `naming`, `наименование`
  - `brand`/`бренд`, `barcode`/`штрихкод`, `category`/`категория`, `unit`/`единица`,
    `qty`/`quantity`/`количество`, `grams`/`масса`/`weight`, `ml`/`объём`,
    `price`/`цена`, `oldprice`/`old_price`, `promo`/`акция`, `availability`/`наличие`,
    `ingredient`/`ingredientcode`/`продукт`, `composition`/`состав`.
- Цена: рубли с дробью (`price`) или копейки (`priceKopecks`); отрицательная — ошибка строки.
  `availability` принимает `in_stock/есть`, `low_stock/мало`, `out_of_stock/нет`.
- **Битые строки не срывают импорт**: они собираются в `errors[]` с номером строки
  (нет артикула, нет названия, количество ≤ 0, некорректная цена, неизвестная единица
  измерения, неизвестный ингредиент), валидные импортируются.
- Если валидных строк нет ни одной — **422** («В импорте нет ни одной валидной строки»,
  `errors` до 50 записей), прогон импорта помечается FAILED.
- Свежесть цены: `staleAfterHours` = 48 ч для `USER_IMPORT` и 0 ч для DEMO
  (`PRICE_FRESHNESS` в `packages/shared/src/config/index.ts`: `defaultStaleAfterHours: 48`,
  `demoStaleAfterHours: 0`); устаревшая цена помечается `priceStale`, демо — `isDemoCatalog`.
- Импорт пишется в аудит (`action: 'catalog.import'`).

### Живое исследование реальных источников цен (2026-12-06, пробы с этой машины)

Проверены реальные источники (не догадки — HTTP-пробы и чтение открытых исходников):

| Сеть | Результат пробы | Вывод |
| --- | --- | --- |
| **Магнит** (magnit.ru) | Сайт и поиск `https://magnit.ru/search?term=...` отдают **200 с реальными ценами** (проверено: «молоко» → Простоквашино 99,99 ₽ и др.) | **Работает через браузер** (см. инструмент ниже) |
| Пятёрочка (5ka.ru) | IP-блок сети на уровне WAF: 403 «Проблемы со связью» даже в настоящем браузере | Недоступно с этой машины/сети |
| Самокат (api-web.samokat.ru) | 403 Forbidden | Закрыто |
| Лента (lenta.com) | 401 (антибот-челлендж) | Закрыто без браузерной сессии |

Открытые референсы (изучены, не скопированы): [`pyaterochka_api`](https://github.com/Open-Inflation/pyaterochka_api)
(рабочий клиент 5ka.ru через прогрев headless-браузера camoufox; каталог-эндпоинты
`5d.5ka.ru/api/catalog/v2|v3/stores/{SAP}/...`), [`magnit-parser`](https://github.com/noen51/magnit-parser)
(парсер Магнита через реальный браузер с persistent-профилем).

**Инструмент `tools/fetch-magnit-prices.mjs`** (работает, проверен живьём 06.12.2026):
открывает поиск Магнита в headless Edge (Playwright, `channel: 'msedge'`), извлекает
карточки (sku, название, цена/старая цена в копейках) и пишет CSV, совместимый с
`POST /catalog/import` (`sku,name,priceKopecks,oldPriceKopecks`) + мету с оговорками.

```powershell
node tools/fetch-magnit-prices.mjs --query "молоко" --query "хлеб" --limit 12
# → tools/magnit-prices/magnit-<дата>.csv + .meta.json
```

Честные оговорки инструмента (дублируются в .meta.json):
- цены **не привязаны к конкретному магазину** (адрес на сайте не выбирался; локальная
  цена и остаток требуют выбора магазина — следующий шаг автоматизации);
- извлечение из отрисованной страницы: возможны артефакты в названиях;
- скрейпинг публичной страницы может противоречить оферте сайта — решение о
  промышленном использовании принимает владелец проекта; при импорте цены получают
  `sourceType` импорта и `fetchedAt`, ничего не выдаётся за официальный API.

Официальный путь (ключи/партнёрские договоры сетей) остаётся приоритетным: см. «Путь включения» выше.

---

## 2. Telegram (бот + привязка аккаунтов)

**Статус: код готов, но НЕ ПОДКЛЮЧЕНО — нет ключей (внешний блокер).**

Подтверждено смоуком 06.12.2026: `POST /telegram/link-code` → **503 INTEGRATION_UNAVAILABLE**.
Запуск бота без ключей → exit 1 с честным сообщением, сеть не трогает (зафиксировано 06.12.2026).

### Что есть в коде

API (`apps/api/src/modules/telegram/`):
- `POST /api/v1/telegram/link-code` (авторизованный) — одноразовый код привязки, подпись HMAC-SHA256
  по `SESSION_SECRET`, TTL 15 минут, deep-link `https://t.me/<username>?startapp=<code>`.
  Без `TELEGRAM_BOT_TOKEN` или `TELEGRAM_BOT_USERNAME` → **503 INTEGRATION_UNAVAILABLE**
  с `requiredEnv`.
- `POST /api/v1/telegram/internal/link` (публичный маршрут, защита заголовком `x-internal-token`) —
  привязка от бота: сверяет токен, проверяет код, привязывает `TelegramAccount`.
- `GET /api/v1/telegram/internal/by-telegram/:telegramUserId` — поиск пользователя по Telegram id,
  тоже под `x-internal-token`.
- Поведение при проблемах с токеном (`telegram.service.ts`):
  - `INTERNAL_API_TOKEN` в env не задан → **503 INTEGRATION_UNAVAILABLE** (даже при правильном заголовке);
  - заголовок отсутствует/не совпадает → **401 UNAUTHORIZED** (сравнение constant-time);
  - код истёк/подделан → 400; чужой Telegram к занятому аккаунту → 409.

Бот (`apps/bot/src/`):
- `config.ts`: обязательны `TELEGRAM_BOT_TOKEN` и `TELEGRAM_BOT_USERNAME`
  (username без «@», шаблон `[A-Za-z0-9_]{3,64}`); без них процесс завершается с кодом 1
  и русским сообщением — сетевых обращений нет (`main.ts`).
- Опционально: `API_BASE_URL` (по умолчанию `http://127.0.0.1:3001/api/v1`),
  `BOT_API_TIMEOUT_MS` (по умолчанию 10 000, диапазон 1 000–120 000),
  `INTERNAL_API_TOKEN`. Без `INTERNAL_API_TOKEN` бот стартует с предупреждением:
  внутренние эндпоинты API ответят 503, привязка работать не будет.
- `api.ts` — HTTP-клиент только к реальным эндпоинтам `telegram/internal/link` и
  `telegram/internal/by-telegram/:id`; неудача возвращается как `ApiFailure` с кодом ошибки API,
  без «демо-данных».

### Переменные и обязанность совпадения

В `apps/api/.env` и `apps/bot/.env` значения `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`
и `INTERNAL_API_TOKEN` **должны совпадать** (бот шлёт `x-internal-token`, API сверяет с ENV).
На момент написания этого документа `apps/bot/.env` на диске отсутствует (проверено поиском файлов);
`apps/api/.env` существует.

### Что нужно от внешней стороны и путь включения

1. Создать бота через @BotFather → токен; выбрать имя бота (username).
2. Придумать общий `INTERNAL_API_TOKEN` (длинная случайная строка) и прописать одинаково
   в `apps/api/.env` и `apps/bot/.env`.
3. `pnpm.cmd --filter @nutriweek/bot dev` — бот стартует с long polling (`bot.launch`).
   Запуск бота против реального Telegram в этом окружении **не выполнялся** (нет ключей).

---

## 3. Электронная почта (SMTP, сброс пароля)

**Статус: НЕ ПОДКЛЮЧЕНО — SMTP отсутствует (внешний блокер). Отправка писем кодом не реализована.**

- Переменные (env.ts): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`.
- Фактическое поведение `POST /api/v1/auth/password/reset`
  (`apps/api/src/modules/auth/auth.service.ts`, метод `requestPasswordReset`):
  - без `SMTP_HOST` или `MAIL_FROM` → **404 NOT_FOUND** с текстом «Сброс пароля недоступен:
    не настроен почтовый канал (SMTP_HOST/MAIL_FROM)…» — операция не имитируется.
    Подтверждено зафиксированным смоуком 06.12.2026.
  - На существующий e-mail до проверки пишется запись аудита `auth.password_reset_requested`
    с `mailTransport: not_configured|configured`.
- **Честная оговорка по коду:** даже при заданных `SMTP_HOST`/`MAIL_FROM` метод возвращает
  `{ accepted: true }`, но фактической отправки письма в коде нет (нет SMTP-клиента; в
  `apps/api/package.json` нет почтовой зависимости). То есть «включение» интеграции сегодня
  сводится к перестанию получать 404; отправка писем — отдельная задача разработки.

### Путь включения

Полноценно: получить SMTP-доступ → дописать в `requestPasswordReset` реальную отправку
(генерация токена сброса, письмо) → задать `SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASSWORD/MAIL_FROM`.

---

## 4. Внутренний канал «бот → API»

**Статус: реализован, не активен** (работает только вместе с Telegram-пунктом; `INTERNAL_API_TOKEN`
не задан → внутренние маршруты отвечают 503, подтверждено смоуком).

- Заголовок: `x-internal-token`; сверка constant-time (`timingSafeEqual`).
- Маршруты: `POST /telegram/internal/link`, `GET /telegram/internal/by-telegram/:telegramUserId`.
- Включается заданием одинакового `INTERNAL_API_TOKEN` в API и боте.

---

## 5. Redis / кэш

**Статус: НЕ РЕАЛИЗОВАНО (не блокер запуска).** Кэш — in-memory в процессе API.
Переменные `REDIS_URL`, `CACHE_TTL_SECONDS` кодом не читаются (см. `.env.example`, раздел
«переменные, которые кодом ещё НЕ читаются»; в `env.ts` их нет).

---

## 6. Пищевая ценность товаров/ингредиентов (USDA / ГКУ)

**Статус: НЕ СВЕРЕНО (внешний блокер качества данных).** Из зафиксированного: 95 записей
имеют `confidence=EXACT`, остальные — `ESTIMATED`; сверки с USDA/ГКУ не выполнялось.
В API это отражается явно (поля confidence/source), подделка «точная» ценность не выдаётся.

---

## Сводная таблица блокеров

| Интеграция | Статус | Код-ответ сейчас | Чего не хватает | Включается |
|---|---|---|---|---|
| Каталоги сетей (4) | ❌ не подключено | 503 на /retailers/sync; 403 для USER | Официальный доступ/ключи сетей | Адаптеры `RetailerProvider` + ключи; временно — POST /catalog/import |
| Telegram-бот | ❌ нет ключей | 503 на /telegram/link-code; бот exit 1 | Токен @BotFather | env в API и боте, запуск бота |
| Telegram internal-канал | ⚠️ код есть, не активен | 503 на internal/* без токена | INTERNAL_API_TOKEN | Совпадение токена в API и боте |
| SMTP (сброс пароля) | ❌ нет SMTP + отправка не реализована | 404 на /auth/password/reset | SMTP-доступ + код отправки | env + доработка auth.service |
| Redis | ❌ не реализовано | — | — | не предусмотрено кодом |
| Пищевая ценность USDA/ГКУ | ❌ не сверено | — (данные помечаются ESTIMATED) | Доступ к справочникам, сверка | Ручная/автоматическая сверка данных |