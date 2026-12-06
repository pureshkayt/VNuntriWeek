# @nutriweek/bot — Telegram-бот NutriWeek

Пакет монорепо (`apps/bot`, pnpm workspace). Назначение одно: **привязка Telegram-аккаунта к
аккаунту NutriWeek** через одноразовый код, который выдаёт веб-приложение. Бот не считает калории,
не показывает меню и не хранит данные о питании — он только вызывает внутренние эндпоинты
NutriWeek API и переводит их ответы в человеческий текст.

Стек: TypeScript (ESM, `type: module`), [Telegraf v4](https://telegraf.js.org) (long polling),
нативный `fetch`, `dotenv`, vitest.

---

## 1. Состояние на текущий момент

Код пакета написан, собирается и проходит тесты. **Живой запуск невозможен из-за отсутствия ключей** —
это блокер, а не заглушка: моков Telegram API в пакете нет, «демо-ответов» тоже нет.

| Что нужно | Где должно быть | Сейчас |
| --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | `apps/bot/.env` | нет (токен выдаёт @BotFather) |
| `TELEGRAM_BOT_USERNAME` | `apps/bot/.env` | нет |
| `INTERNAL_API_TOKEN` | `apps/bot/.env` **и** `apps/api/.env`, одинаковое значение | нет ни там, ни там |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` на стороне API | `apps/api/.env` | нет — API не умеет выдавать deep-link |
| NutriWeek API запущен | `http://127.0.0.1:3001/api/v1` | запущен отдельно, этим пакетом не поднимается |

Без `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BOT_USERNAME` процесс **не стартует**: печатается список
недостающих переменных и код выхода `1`. Никаких сообщений «бот запущен» в этом случае нет.
Проверено на собранном `dist/main.js`:

```
Файл окружения: файл C:\Projects\nutriweek\apps\bot\.env не найден. Используются переменные окружения процесса.
Конфигурация бота неполна — не заданы: TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME. Укажите переменные в apps/bot/.env (образец: apps/bot/.env.example) или в окружении процесса.
Бот не запущен: без обязательных переменных обращение к Telegram API невозможно.
exit code = 1
```

Если обязательные переменные есть, но нет `INTERNAL_API_TOKEN`, бот стартует и честно предупреждает:
команды привязки будут получать от API `503 INTEGRATION_UNAVAILABLE` (проверка токена в
`apps/api/src/modules/telegram/telegram.service.ts`).

---

## 2. Установка и запуск

```powershell
cd C:\Projects\nutriweek
pnpm.cmd install                      # зависимости пакета уже установлены (telegraf 4.16.3)
Copy-Item apps\bot\.env.example apps\bot\.env
# заполнить apps\bot\.env значениями из BotFather и из apps\api\.env
pnpm.cmd --filter @nutriweek/bot dev      # tsx watch src/main.ts
pnpm.cmd --filter @nutriweek/bot build && pnpm.cmd --filter @nutriweek/bot start
```

## 3. Переменные окружения (`apps/bot/.env`)

| Переменная | Обязательна | Значение по умолчанию | Что делает |
| --- | --- | --- | --- |
| `TELEGRAM_BOT_TOKEN` | да | — | токен от @BotFather; без него бот не запускается |
| `TELEGRAM_BOT_USERNAME` | да | — | имя бота без «@» (`/^[A-Za-z0-9_]{3,64}$/`); нужно для deep-link и текста подсказок |
| `API_BASE_URL` | нет | `http://127.0.0.1:3001/api/v1` | базовый путь NutriWeek API (только `http`/`https`) |
| `INTERNAL_API_TOKEN` | нет (но без него привязка не работает) | — | значение заголовка `x-internal-token` |
| `BOT_API_TIMEOUT_MS` | нет | `10000` (диапазон 1000–120000) | таймаут одного запроса к API |

Валидация явная: не-URL, не-http схема, нечисловой или выходящий за диапазон таймаут, имя бота с
пробелами — всё это `ConfigurationError` с русским текстом и отказом запускаться. Файл `.env`
читается относительно пакета (`apps/bot/.env`), одинаково из `src/` и из `dist/`; переменные процесса
имеют приоритет над файлом.

---

## 4. Какие эндпоинты API реально используются

Эндпоинты взяты из `apps/api/src/modules/telegram/telegram.controller.ts` (префикс `api/v1` задан в
`apps/api/src/main.ts`), оба — внутренние, с заголовком `x-internal-token`:

| Метод и путь | Как вызывает бот | Ответ успеха |
| --- | --- | --- |
| `POST /api/v1/telegram/internal/link` | `{ telegramUserId, code, botUsername }` | `{ linked: true, userId, telegramUserId }` |
| `GET /api/v1/telegram/internal/by-telegram/:telegramUserId` | `/start` без кода и `/status` | `{ linked: true, userId }` или `{ linked: false, userId: null }` |

Ошибки API разбираются из реального формата `{ error: { code, message, details?, requestId? } }`
(`packages/shared/contracts` → `apiErrorSchema`, коды из `apps/api/src/common/errors/app-error.ts`).
Клиент добавляет собственные коды: `NETWORK_ERROR`, `NETWORK_TIMEOUT`, `UNEXPECTED_RESPONSE`.
Неожиданный ответ **не** превращается в успешную привязку.

Эндпоинты модуля Telegram, которые бот **не** использует (требуют авторизованной сессии
пользователя веб-приложения, `@CurrentUser()`):

- `POST /api/v1/telegram/link-code` — выдаёт `{ code, expiresAt, deepLink }`, где
  `deepLink = https://t.me/<bot>?startapp=<code>`; код подписан, TTL 15 минут. Требует
  `TELEGRAM_BOT_TOKEN` + `TELEGRAM_BOT_USERNAME` на стороне API, иначе `503 INTEGRATION_UNAVAILABLE`.
- `GET /api/v1/telegram/status` — расширенный статус (`botConfigured`, `linkedAt`, `lastSeenAt`).
- `DELETE /api/v1/telegram/link` — отвязка.

Бот не может вызвать их сам: у него нет пользовательской сессии. Поэтому `/status` опирается только
на `by-telegram`, а текст подсказки ссылается на веб-версию.

## 5. Сценарий привязки

1. Пользователь в веб-версии запрашивает код (`POST /api/v1/telegram/link-code`).
2. Он открывает `https://t.me/<bot>?startapp=<code>` — Telegram присылает боту
   `/start startapp=<code>`.
3. Бот вызывает `POST /telegram/internal/link` с этим кодом и своим `ctx.from.id`.
4. Ответ API переводится в текст: успех / «код истёк — запросите новый» / «уже привязан другой
   Telegram-профиль» / «сервис недоступен, не настроен INTERNAL_API_TOKEN» и т. д.

## 6. Команды бота

- `/start` (с `startapp=<код>`) — привязать аккаунт.
- `/start` (без кода) — показать, привязан ли текущий Telegram-аккаунт.
- `/status` — проверка привязки.
- `/help` — список команд и адрес API.

Обработчики ошибок Telegraf (`bot.catch`) пишут сбой в лог, не роняя polling.

## 7. Команды пакета и фактические результаты

```powershell
pnpm.cmd --filter @nutriweek/bot typecheck   # exit 0
pnpm.cmd --filter @nutriweek/bot test        # exit 0: 4 файла, 48 тестов
pnpm.cmd --filter @nutriweek/bot build       # exit 0: dist/{api,bot,config,main}.{js,d.ts,map}
pnpm.cmd --filter @nutriweek/bot lint        # exit 0
```

Тесты не требуют Telegram и не выходят в сеть: транспорт подменяется на уровне опции `fetch`
(`createTelegramApi({ fetch })`) с настоящими объектами `Response`, а команды бота тестируются через
интерфейс `CommandView`. Покрыты: успех, `401 UNAUTHORIZED`, `409 CONFLICT`,
`503 INTEGRATION_UNAVAILABLE` (с `details.requiredEnv`), истёкший код (`400 VALIDATION_ERROR`),
таймаут, сетевая ошибка, неожиданный ответ, отсутствие `x-internal-token` без токена, отказ запуска
без обязательных переменных (в том числе проверка, что `fetch` не вызывается ни разу).

## 8. Файлы

```
apps/bot/package.json              # @nutriweek/bot, type: module, dev/build/start/typecheck/lint/test
apps/bot/tsconfig.json             # extends ../../tsconfig.base.json
apps/bot/tsconfig.build.json       # rootDir src → dist, тесты исключены
apps/bot/vitest.config.ts          # алиасы на src @nutriweek/shared
apps/bot/.env.example              # образец переменных
apps/bot/src/config.ts             # dotenv + явная валидация, ConfigurationError
apps/bot/src/api.ts                # x-internal-token, таймаут, нормализация ошибок API
apps/bot/src/bot.ts                # команды /start, /status, /help; CommandView; тексты ошибок
apps/bot/src/main.ts               # сборка: конфиг → API → Telegraf launch, SIGINT/SIGTERM → stop
apps/bot/src/*.test.ts             # 48 тестов
```

## 9. Чего здесь сознательно нет

- Моков Telegram, фейковых ответов и «демо-привязки» — при недоступном API бот сообщает об этом.
- Изменений в `apps/api`, `apps/web`, `packages/*` — они только читались.
- Собственного хранилища: бот не держит состояние, источником истины остаётся NutriWeek API.
