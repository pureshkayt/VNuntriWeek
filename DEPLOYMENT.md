# NutriWeek — развёртывание (Deployment)

Дата актуальности: 06.12.2026. Все команды — PowerShell 5.1, только `pnpm.cmd`;
в каждой новой pwsh-сессии: `$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;$env:PATH"`.

**Что проверено запуском (зафиксировано 06.12.2026):** локальный API (поднят на 3001,
смоук `tools\smoke-plan.mjs` → `SMOKE PLAN: OK (0 unexpected statuses)`) и веб-сервер
(`next dev`). **Docker Desktop 4.101.0 установлен на машине разработки (winget) + WSL 3.0.5
( winget Microsoft.WSL); проверка `docker compose up` ещё не выполнена — требуется
перезагрузка ПК после установки WSL (компонент VirtualMachinePlatform был включён заранее).**
Dockerfile и docker-compose написаны по значениям из кода.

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
| Docker-образы (api/web/bot) | ⏳ установлено, проверка отложена | Docker Desktop 4.101.0 + WSL 3.0.5 установлены 06.12.2026; `docker compose up` — после перезагрузки ПК (требование WSL) |
| docker compose up | ⏳ не выполнено | то же; статус зафиксирован в BUILD_STATUS.md |
| Миграции на чистой продакшен-БД | ⚠️ косвенно | `migrate deploy` выполняется интеграционными тестами на свежей `nutriweek_test` (59/59, 06.12.2026) |

---

## 5. Варианты хостинга в РФ (исследование 06.12.2026)

Стек NutriWeek для продакшена: NestJS API + Next.js web + PostgreSQL 17 + (опц.) Telegram-бот.
Требование владельца: «код тупо подтягивался с Гитхаба» (push → автодеплой), ссылка для друзей,
оплата в рублях, серверы в РФ.

| Платформа | Free-уровень | Бэкенд (NestJS) на Free | PostgreSQL | Автодеплой из GitHub | Цены после free |
|---|---|---|---|---|---|
| **RelaxDev** (relaxdev.ru) | 500 ₽ на баланс при регистрации (без карты) = 15 дней полного PRO | Да (на PRO/триале) | PostgreSQL 17 в один клик, `DATABASE_URL` автоматически | Да (GitHub/GitLab/GitVerse/GitFlic + свой GitRelax) | 33 ₽/сутки (990 ₽/мес) с баланса; при исчерпании баланс-проекты встают (данные хранятся месяц) |
| **Amvera** (amvera.ru) | нет (Stopped-проекты не тарифицируются) | Да (платно) | Managed PostgreSQL от 290 ₽/мес | Да (webhook GitHub) | Приложение от 290 ₽/мес (0.25 CPU/500 МБ) + БД 290 ₽/мес ≈ 900–1300 ₽/мес за стек |
| **Layero** (layero.ru) | 0 ₽: 5 проектов, git-деплой, Node SSR 256 МБ/0.25 vCPU, превью коммитов | Да, но без БД на Free | Только на Pro (990 ₽/мес, 512 МБ) | Да | Pro 990 ₽/мес; на Free приложения «спят» (холодный старт) |
| **Татнет** (tatnet.ru) | 0 ₽ навсегда: безлимит деплоев/поддоменов *.tatnet.app, SSL | Нет (бэкенды и Docker — с тарифа Базовый 499 ₽/мес) | Managed PostgreSQL (платно); Supabase-free 100 МБ, пауза после 7 дней простоя | Да (подключение репозитория, push = деплой) | Базовый 499 ₽/мес + БД |

**Рекомендация (обсуждено с владельцем 06.12.2026):** начать с **RelaxDev** — триал 500 ₽ без
карты покрывает 15 дней полного PRO включая PostgreSQL 17; git-деплой из GitHub ровно тот
сценарий, который нужен; у платформы есть MCP-коннектор и Bot Lab для Telegram-бота.
Альтернатива «ровно 0 ₽»: Layero Free (web+API) + внешняя бесплатная PostgreSQL (Neon) —
но с холодными стартами и зарубежной БД. Решение владельца: на момент фиксации в этом
документе хостинг не выбран; выбор сделан не был — раздел описывает исследованные варианты.

После выбора платформы: подключить репозиторий `pureshkayt/VNuntriWeek`, завести переменные
из `.env.example` (секреты — только в панели платформы), прогнать `migrate deploy` + seed,
настроить расписание импорта прайсов (крон платформы или `tools/`-скрипты по расписанию).