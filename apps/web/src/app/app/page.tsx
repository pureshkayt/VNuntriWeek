import Link from 'next/link';

import { ApiError, type PlanViewDto, type ShoppingListSummaryDto } from '@nutriweek/api-client';

import { DemoCatalogBadge, OptimalityNotice, WarningsList } from '../../components/data-honesty';
import { Alert, ApiErrorNotice, Badge, Card, EmptyState, PageHeader, Stat } from '../../components/ui';
import { createServerApi } from '../../lib/server-api';
import { getServerSession } from '../../lib/session';
import { formatDateRu, formatKcal, formatPercent, formatRubles, numberOrDash } from '../../lib/format';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Обзор' };

/** Серверный запрос может не получиться: показываем ровно то, что ответил API, включая ошибку. */
async function tryLoad<T>(label: string, run: () => Promise<T>): Promise<{ value: T | null; error: unknown }> {
  try {
    return { value: await run(), error: null };
  } catch (error) {
    const hint = error instanceof ApiError ? `${label}: ${error.status} ${error.code}` : `${label}: сбой запроса`;
    return { value: null, error: error ?? new Error(hint) };
  }
}

/** Обзор приложения: URL `/app` (вход через login ведёт именно сюда). */
export default async function AppOverviewPage() {
  const { user } = await getServerSession();
  if (!user) return null; // layout уже редиректит на /login

  const api = await createServerApi();

  const snapshot = await tryLoad('GET /users/me', () => api.users.me());
  const targets = await tryLoad('GET /nutrition/targets', () => api.nutrition.targets());
  const plan = await tryLoad<PlanViewDto>('GET /plans/current', () => api.plans.current());
  const lists = await tryLoad<ShoppingListSummaryDto[]>('GET /shopping-lists', () => api.shopping.lists());

  const me = snapshot.value;
  const missing = me?.missingForPlan ?? [];

  return (
    <>
      <PageHeader
        title={`Обзор: ${me?.user.displayName ?? user.displayName}`}
        subtitle="Данные подтягиваются из вашего профиля: нормы, план, корзина и списки покупок."
        actions={
          <Link className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium" href="/onboarding">
            Изменить профиль и данные расчёта
          </Link>
        }
      />

      {snapshot.error ? <ApiErrorNotice error={snapshot.error} /> : null}

      {me && missing.length > 0 ? (
        <Alert tone="warn" title="Для подбора рациона не хватает данных">
          <ul className="list-disc pl-5 text-slate-700">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p>
            <Link className="font-medium text-teal-800 underline" href="/onboarding">
              Заполнить профиль и настройки
            </Link>
          </p>
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Энергетическая цель"
          value={formatKcal(targets.value?.kcalTarget ?? null)}
          hint={targets.error ? 'API не вернул норму' : 'ориентир, формула Миффлина — Сан Жеора'}
        />
        <Stat
          label="Активный план"
          value={plan.value ? `${plan.value.daysCount} дн. · ${plan.value.householdSize} чел.` : 'плана нет'}
          hint={plan.value ? `версия ${plan.value.version}, с ${formatDateRu(plan.value.startDate)}` : 'создайте на странице «План»'}
        />
        <Stat
          label="Бюджет плана"
          value={plan.value ? formatRubles(plan.value.budgetKopecks) : '—'}
          hint={plan.value?.usesDemoCatalog ? 'цены из демо-каталога' : undefined}
        />
        <Stat
          label="Списков покупок"
          value={lists.value ? String(lists.value.length) : '—'}
          hint={lists.error ? 'API не вернул списки' : 'открываются со страницы «Список покупок»'}
        />
      </div>

      {targets.error ? <ApiErrorNotice error={targets.error} /> : null}
      {targets.value ? (
        <Card title="Нормы питания по вашему профилю" description="Считаются сервером по профилю; это ориентир, не медицинская рекомендация.">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Базовый обмен (BMR)" value={formatKcal(targets.value.bmrKcal)} />
            <Stat label="Расход с активностью (TDEE)" value={formatKcal(targets.value.tdeeKcal)} />
            <Stat
              label="Белки / жиры / углеводы"
              value={
                targets.value.macros
                  ? `${numberOrDash(targets.value.macros.proteinG, ' г')} / ${numberOrDash(targets.value.macros.fatG, ' г')} / ${numberOrDash(targets.value.macros.carbsG, ' г')}`
                  : '—'
              }
              hint={
                targets.value.macros
                  ? `${formatPercent(targets.value.macros.proteinPct / 100, 0)} / ${formatPercent(targets.value.macros.fatPct / 100, 0)} / ${formatPercent(targets.value.macros.carbsPct / 100, 0)}`
                  : undefined
              }
            />
          </div>
          {targets.value.notices.length > 0 ? <WarningsList warnings={targets.value.notices} title="Что важно знать" /> : null}
        </Card>
      ) : null}

      <Card
        title="Текущий рацион"
        actions={
          <Link
            className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white"
            href={missing.length > 0 ? '/onboarding' : '/app/plan'}
          >
            {missing.length > 0 ? 'Заполнить профиль и открыть план' : 'Открыть план'}
          </Link>
        }
      >
        {plan.error ? <ApiErrorNotice error={plan.error} /> : null}
        {!plan.value && !plan.error ? (
          <EmptyState title="Активного плана нет">
            {missing.length > 0 ? (
              <p>
                Сначала заполните профиль: мастер задаст несколько вопросов о питании и ограничениях, и план соберётся
                под вас за один шаг.{' '}
                <Link className="font-medium text-teal-800 underline" href="/onboarding">
                  Заполнить профиль
                </Link>
              </p>
            ) : (
              <p>
                Перейдите на страницу <Link className="font-medium text-teal-800 underline" href="/app/plan">«План»</Link> и нажмите
                «Собрать план»: сервер подберёт блюда под профиль, бюджет и сети.
              </p>
            )}
          </EmptyState>
        ) : null}
        {plan.value ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Badge tone="ok">статус: {plan.value.status}</Badge>
              {plan.value.householdSize ? <Badge>{plan.value.householdSize} человек</Badge> : null}
              <DemoCatalogBadge usesDemoCatalog={plan.value.usesDemoCatalog} />
              {plan.value.energyCoverage !== null ? (
                <Badge tone={plan.value.energyCoverage < 0.8 ? 'warn' : 'ok'}>
                  покрытие цели {formatPercent(plan.value.energyCoverage, 0)}
                </Badge>
              ) : null}
            </div>
            <WarningsList warnings={plan.value.warnings} />
            <OptimalityNotice optimalGuaranteed={plan.value.optimalGuaranteed} />
            <div className="flex flex-wrap gap-2">
              <Link className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium" href="/app/basket">
                Корзина
              </Link>
              <Link className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium" href="/app/shopping-list">
                Список покупок
              </Link>
            </div>
          </div>
        ) : null}
      </Card>

      {lists.value && lists.value.length > 0 ? (
        <Card title="Списки покупок" description="Каждый список создан пересчётом корзины.">
          <ul className="space-y-2 text-sm">
            {lists.value.map((list) => (
              <li key={list.id} className="flex flex-wrap items-center gap-2">
                <Link className="font-medium text-teal-800 underline" href={`/app/shopping-list?list=${encodeURIComponent(list.id)}`}>
                  {formatDateRu(list.createdAt)}
                </Link>
                <span>
                  {list.itemCount} позиций · {formatRubles(list.totalKopecks)}
                </span>
                <BasketStateBadge closedAt={list.closedAt} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

function BasketStateBadge({ closedAt }: { closedAt: string | null }) {
  return closedAt ? <Badge tone="neutral">закрыт {formatDateRu(closedAt)}</Badge> : <Badge tone="ok">открыт</Badge>;
}