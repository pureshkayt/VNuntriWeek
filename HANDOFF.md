# NutriWeek — рабочая инструкция для другого ассистента (дизайн и переработка интерфейса)

Документ для ИИ-агента, который будет продолжать проект: пушить обновления, запускать
контейнеры, запускать проверки и заниматься дизайном интерфейса. Секреты (пароли, токены,
ключи API) в этот документ сознательно НЕ включены — они у владельца проекта и выдаются
точечно.

## 1. Что это за продукт

NutriWeek — платформа здорового питания: персональные нормы калорийности (формула
Миффлина — Сан Жеора), цели (похудение/поддержание/набор с безопасными смещениями
калорийности), подбор блюд на неделю под ограничения и бюджет, корзина и список покупок
по выбранным сетям. Есть гостевой режим (временный аккаунт без регистрации), роли
USER/ADMIN, мастер онбординга из шести шагов.

Стек: Next.js 16 (App Router) + React 19 + TypeScript + Tailwind; NestJS 12 (REST +
Swagger); PostgreSQL 17 + Prisma 7; Telegraf (Telegram-бот); pnpm workspaces;
Docker Compose; Vitest (unit + интеграционные против реальной PostgreSQL); Playwright (e2e);
CI GitHub Actions (два job'а: verify и integration).

## 2. Структура репозитория

- `packages/shared` — доменные enum'ы, схемы Zod, константы безопасности, i18n-подписи
  (включая `dislikeCategory`, цели, сложности). Изменял схемы — пересобирай пакет.
- `packages/domain` — чистая логика: расчёт норм (`nutrition/target.ts`), планировщик
  (`planning/plan-builder.ts`), скоринг рецептов (`recipes/scoring.ts`), спрос на продукты
  (`basket/demand.ts`, там же `STAPLE_INGREDIENT_CODES` — соль/сахар не попадают в список
  покупок), фильтрация рецептов (`recipes/filtering.ts`).
- `packages/api-client` — типизированный HTTP-клиент (`client.ts`, `dto.ts`).
- `apps/api` — NestJS: модули auth/users/nutrition/planning/recipes/catalog/basket/
  shopping/reference/retailers/admin.
- `apps/web` — Next.js: страницы `/` (лендинг), `/guest`, `/login`, `/register`,
  `/forgot-password`, `/onboarding` (мастер), `/app/*` (обзор, план, корзина, списки,
  блюда, профиль).
- `apps/bot` — Telegram-бот (запуск только через `--profile bot` и при живом токене).
- `e2e/` — Playwright-спеки; `tools/` — вспомогательные скрипты; документы:
  `BUILD_STATUS.md`, `INTEGRATIONS.md`, `DEPLOYMENT.md`, `RELEASE_CHECKLIST.md`.

## 3. Запуск и проверки (проверено на Windows, PowerShell 5.1)

```powershell
# Контейнерный стек (рекомендуется для просмотра):
$env:PATH = "C:\Program Files\Docker\Docker\Resources\bin;$env:PATH"
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d db api web
# Пересборка после правок веб-кода (Next 16 запаковывает env в билд!):
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build web
# Миграции и сид в контейнере:
docker compose -f docker-compose.yml -f docker-compose.local.yml run --rm api pnpm --filter @nutriweek/api exec prisma migrate deploy
docker compose -f docker-compose.yml -f docker-compose.local.yml run --rm api pnpm --filter @nutriweek/api run db:seed
```

Проверки перед коммитом (все должны быть зелёными):

```powershell
$env:PATH = "C:\Program Files\nodejs;$env:APPDATA\npm;$env:PATH"
pnpm.cmd --filter @nutriweek/shared build
pnpm.cmd --filter @nutriweek/domain build
pnpm.cmd --filter @nutriweek/api-client build
pnpm.cmd --filter @nutriweek/api typecheck
pnpm.cmd --filter @nutriweek/web typecheck
pnpm.cmd --filter @nutriweek/domain test          # unit домена
pnpm.cmd --filter @nutriweek/api test             # unit API
pnpm.cmd --filter @nutriweek/api test:integration # интеграционные, нужна PostgreSQL 17 на localhost:5432
```

CI на GitHub запускается сам при push в `main`; зелёный CI — обязательное условие
готовности коммита.

## 4. Git

- Remote: `https://github.com/pureshkayt/VNuntriWeek.git`, ветка `main`.
- Push требует PAT с правами Contents + Workflows; токен запрашивай у владельца,
  в репозиторий и в документы его не класть.
- Коммиты — по существу, сообщение на русском или английском, один смысл на коммит.
- После push проверь статус CI через GitHub API или вкладку Actions.

## 5. Жёсткие правила проекта (не нарушать)

1. Не имитировать выполненную работу и не подменять реальные интеграции фиктивными
   данными. Внешний источник недоступен — документируй блокер, а не фейкай ответ.
2. Точные математические расчёты не отдавать нейросети: все числа считает домен/БД.
3. Критические операции покрыть тестами (unit домена, интеграционные API, e2e для ключевых
   потоков).
4. Демонстрационные каталоги/цены обязательно маркировать (демо-бейджи, `usesDemoCatalog`).
5. Персональные данные здоровья не логировать и не отдавать без сессии.
6. Чужие рецепты/фото со сторонних сайтов не копировать (авторские права): иллюстрации
   блюд — собственные (`apps/web/src/components/dish-art.tsx`).

## 6. Конвенции UI/UX (текущие договорённости с владельцем)

- Никаких технических текстов пользователю: никаких «GET /users/me/export возвращает…»,
  «POST /plans/meals/replace», кодов enum'ов в списках — только человеческие подписи
  (русские), пояснения «как выбрать» под полями.
- Пояснения к полям: активность (комбинации в `profile-step.tsx`), сложность блюд,
  цель и её влияние на калорийность, ограничение «жёсткое/мягкое».
- Гость не видит кнопку «Выйти из аккаунта»; мастер доступен и зарегистрированным
  (интерфейс правки данных), данные шагов не теряются при переключении вкладок.
- Мобильная версия: свайпы влево/вправо листают шаги мастера; остальные страницы должны
  адаптироваться (сейчас grid + flex, брейкпоинты sm/md).
- Компоненты: `apps/web/src/components/ui.tsx` (Card, Field, Button, Badge, Alert, Stat…),
  `forms.tsx` (CheckboxGroup, NumberField, SwitchField, TextListField), `dish-art.tsx`,
  `city-combobox.tsx`, `store-map-picker.tsx`, `ingredient-picker.tsx`.
- Мастер онбординга: шаги скрыты, но смонтированы (`wizard.tsx`); beforeunload
  предупреждает только после реального ввода.

## 7. Известные внешние блодеры (не чинить «в лоб», проверять условия)

- Яндекс.Геокодер и Карты: с текущей сети России-хостинга/провайдера владельца ответы
  403/401 — вероятно, ограничения ключа в кабинете Яндекса (привязка домена/IP).
  Подсказки городов работают с фолбэком на города из каталога магазинов
  (`/reference/geo/suggest`, поле `source`). Карта магазинов (`store-map-picker.tsx`) при недоступности API просто
  не рендерится — это честное поведение.
- `api.telegram.org` недоступен с машины владельца (таймауты): бот локально не
  опрашивается, запускать только на сервере/другой сети.
- SMTP не настроен: восстановление пароля честно отвечает отказом; страница
  `/forgot-password` есть и объясняет причину.
- Лимиты входа/регистрации: 10 попыток за 15 минут на IP (in-memory в процессе API);
  после серии неудач — 429. Счётчик сбрасывается перезапуском API-контейнера.

## 8. Грабли платформы (на что наступали уже)

- Next.js 16 запаковывает результат `next.config.ts` и `NEXT_PUBLIC_*` в билд: runtime-env
  их НЕ переопределяет. Адрес API в контейнере задаётся ENV в build-стадии `Dockerfile.web`.
- Файлы репозитория с разными окончаниями строк (CRLF/LF): некоторые инструменты правок
  падают на CRLF-файлах — для массовых правок надёжнее скрипт на Node с точными подстроками и
  проверкой числа замен.
- PowerShell на машине: только `pnpm.cmd`, без `??` и тернарников в 5.1, `Get-Content` с
  `-Encoding UTF8`; SQL в контейнер psql передавать через stdin (кавыши съедаются).
- Хэши argon2 не гонять через консоль Windows (искажаются): генерировать и писать в один
  процесс внутри контейнера API.
- API использует dist-сборки packages: после правок shared/domain/api-client — rebuild
  пакетов + перезапуск/пересборка контейнеров.
- Память: контейнеры делят ОЗУ со Strata на машине владельца; лишнее останавливать
  `docker compose stop`.

## 9. Задача дизайна (следующий шаг)

Владелец просит переработку интерфейса: красиво, без нагромождения, иконки, карточки,
анимации, тематика еды; мобильная версия со свайпами. Ограничения: собственные
иллюстрации (dish-art), без скрейпа чужих фото; не ломать правила раздела 5; все
страницы перечислены в разделе 2. Приоритет по отзывам владельца: мастер онбординга,
план/замена блюд, список покупок, профиль, лендинг.