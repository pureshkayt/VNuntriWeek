# NutriWeek — развёртывание (Deployment)

Дата актуальности: 06.12.2026. Все команды — PowerShell 5.1, только `pnpm.cmd`;
в каждой новой pwsh-сессии: `$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;$env:PATH"`.

**Что проверено запуском (зафиксировано 06.12.2026):** локальный API (поднят на 3001,
смоук `tools\smoke-plan.mjs` → `SMOKE PLAN: OK (0 unexpected statuses)`) и веб-сервер
(`next dev`). **Docker-сборка НЕ проверена запуском: docker на машине разработки отсутствует.**
Dockerfile и docker-compose написаны по значениям из кода, но `docker compose up` не выполнялся
(пометка продублирована в комментариях самих Dockerfile/compose и в BUILD_STATUS.md).

---

## 1. Локальный запуск (проверенный путь)

### 1.1. Предусловия

- Node.js ≥ 22 (`engines` в корневом `package.json`), pnpm 10.34.9 (corepack).
- PostgreSQL 17 локально (сервер и база `nutriweek_dev`; для интеграционных тестов — `nutriweek_test`).

### 1.2. Установка и сборка

```powershell
Set-Location C:\Projects\nutriweek
pnpm.cmd install                      # зависимости монорепо (frozen-lockfile в docker)

# Порядок сборки workspace-пакетов: сначала зависимости, потом потребители
pnpm.cmd --filter @nutriweek/shared build
pnpm.cmd --filter @nutriweek/domain build
pnpm.cmd --filter @nutriweek/api-client build
```

### 1.3. Окружение API

```powershell
Copy-Item .env.example apps\api\.env   # затем отредактировать apps\api\.env
```

Критично для старта (zod-схема `apps/api/src/common/config/env.ts`):

- `DATABASE_URL` — обязателен (мин. длина 10);
- `SESSION_SECRET` — обязателен, **минимум 32 символа**; без него API отказывается стартовать
  («SESSION_SECRET должен быть не короче 32 символов»);
- `API_PORT` по умолчанию 3001, `API_HOST` — 127.0.0.1;
- `COOKIE_SECURE` по умолчанию `true` — для локального http ставьте `false`,
  иначе браузер не сохранит cookie сессии;
- `TEST_DATABASE_URL` — для интеграционных тестов.

### 1.4. Миграции и сид

Prisma CLI запускается напрямую через node (локальный путь, как в интеграционных хелперах):

```powershell
Set-Location C:\Projects\nutriweek\apps\api
node .\node_modules\prisma\build\index.js migrate deploy
pnpm.cmd run db:seed
```

(`db:seed` = `tsx prisma/seed.ts` из package.json apps/api; сид наполняет справочники —
единицы, ингредиенты, рецепты, демо-каталог; это же подтверждается смоуком, который берёт
справочники из API.)

### 1.5. Запуск

```powershell
# API (каталог apps/api)
pnpm.cmd run dev        # tsx watch src/main.ts → http://127.0.0.1:3001/api/v1

# Веб (каталог apps/web, отдельная сессия)
pnpm.cmd run dev        # next dev → http://localhost:3000
```

**apps/web и адрес API.** Веб ходит в API через Next-rewrite: браузер →
`http://localhost:3000/api/v1/*` → `API_ORIGIN/api/v1/*` (`apps/web/next.config.ts`),
поэтому cookie `nw_session`/`nw_csrf` остаются first-party и CORS не нужен.
Для apps/web заводится `.env.local`:

```env
API_ORIGIN=http://127.0.0.1:3001
API_INTERNAL_BASE_URL=http://127.0.0.1:3001/api/v1
```

Честное уточнение по коду: в `apps/web/next.config.ts` дефолт `process.env.API_ORIGIN ?? 'http://127.0.0.1:3001'`,
то есть текущий код по умолчанию указывает на 3001, а не на 4000 (утверждение про порт 4000
в задании не подтвердилось при чтении файла). Задание `.env.local` всё равно рекомендуется —
явное значение не зависит от дефолтов и совпадает с разделом «Веб-приложение» в `.env.example`.

### 1.6. Проверка после запуска

```powershell
Invoke-RestMethod http://127.0.0.1:3001/api/v1/health
Invoke-RestMethod http://127.0.0.1:3001/api/v1/health/ready
```

---

## 2. Docker Compose (НЕ проверен запуском — docker отсутствует на машине разработки)

Файлы: `docker-compose.yml`, `Dockerfile.api`, `Dockerfile.web`, `Dockerfile.bot` (прочитаны;
команды ниже взяты из заголовка compose-файла):

```powershell
docker compose up --build db api web
# миграции:
docker compose run --rm api node ./node_modules/prisma/build/index.js migrate deploy
# сид:
docker compose run --rm api pnpm --filter @nutriweek/api run db:seed
# бот (только при наличии TELEGRAM_BOT_TOKEN):
docker compose --profile bot up --build
```

Сервисы: `db` (postgres:17-alpine, healthcheck `pg_isready`), `api` (Dockerfile.api,
зависит от healthy db), `web` (Dockerfile.web, `API_ORIGIN=http://api:3001`),
`bot` — под профилем `bot`, требует `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`,
`INTERNAL_API_TOKEN` (compose использует `${VAR:?...}` — без них профиль bot не поднимется).

### Обязательные переменные

- `SESSION_SECRET` ≥ 32 символов — compose подставляет через `${SESSION_SECRET:?...}`;
  без него (или короче 32) API-контейнер не стартует (валидация в env.ts).
- `COOKIE_SECURE=false` в compose выставлено намеренно: до HTTPS браузер по http
  не сохранит cookie с флагом Secure.
- `DATABASE_SSL=false` в локальном compose; в production — `true`.

### Health checks

- Живость: `GET /api/v1/health` (процесс, uptime) — в Dockerfile.api есть HEALTHCHECK
  на этот URL (интервал 30 с, старт-период 20 с).
- Готовность: `GET /api/v1/health/ready` — проверка подключения к PostgreSQL
  (`database: true/false`), при недоступности БД — 503 со статусом `degraded`
  (`apps/api/src/modules/health/health.controller.ts`).

---

## 3. Production-требования

- **HTTPS** на web и API; `COOKIE_SECURE=true` (cookie `nw_session`/`nw_csrf` с флагом Secure).
- **`TRUST_PROXY=true` — только за reverse proxy** (nginx/traefik): без прокси доверять
  `X-Forwarded-For` нельзя (комментарий в `.env.example` и env.ts, по умолчанию `false`).
- **`ALLOW_DEMO_CATALOG=false`** — демо-цены не должны показываться конечным пользователям
  как реальные; реальные цены — только импортом `POST /catalog/import`.
- **`DATABASE_SSL=true`** — строгая проверка TLS к PostgreSQL.
- **`SESSION_SECRET` — случайный, минимум 32 символа, хранится в секрете** (не в репозитории;
  в git-репозитория его и не должно быть — см. RELEASE_CHECKLIST).
- **Регулярный импорт прайсов**: `POST /api/v1/catalog/import` (ADMIN) по расписанию;
  Freshness-модель: 48 ч для реального импорта (`PRICE_FRESHNESS.defaultStaleAfterHours`),
  после чего цены помечаются устаревшими (`priceStale`).
- **Бэкапы PostgreSQL**: регулярный `pg_dump`/snapshot том `nutriweek_db` — в коде проекта
  механизма бэкапов нет, это инфраструктурная задача (см. RELEASE_CHECKLIST: ❌).
- Переменные интеграций (Telegram/SMTP) — по разделу INTEGRATIONS.md; без ключей соответствующие
  функции честно отвечают 404/503.

---

## 4. Честный статус проверки

| Компонент | Проверено запуском? | Доказательство |
|---|---|---|
| API локально | ✅ | поднят на 3001; смоук OK (06.12.2026) |
| Веб локально (`next dev`) | ✅ | зафиксировано 06.12.2026 |
| Docker-образы (api/web/bot) | ❌ **не проверены** | docker на машине разработки отсутствует |
| docker compose up | ❌ **не проверено** | то же; статус зафиксирован в BUILD_STATUS.md |
| Миграции на чистой продакшен-БД | ⚠️ косвенно | `migrate deploy` выполняется интеграционными тестами на свежей `nutriweek_test` (59/59, 06.12.2026) |