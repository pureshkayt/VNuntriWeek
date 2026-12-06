'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type IngredientRefDto, type PlannedMealDto, type PlanViewDto } from '@nutriweek/api-client';

import { DemoCatalogNotice, NutritionFidelity, OptimalityNotice, TargetHonesty, WarningsList } from '../../../components/data-honesty';
import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, Field, PageHeader, Spinner, Stat, TextInput } from '../../../components/ui';
import { getApi } from '../../../lib/client-api';
import { recipeCategoryLabel } from '../../../lib/recipe-labels';
import { BASKET_SCOPE, PLAN_SCOPE, SHOPPING_SCOPE, queryKeys } from '../../../lib/query-keys';
import { formatDateRu, formatKcal, formatMinutes, formatPercent, formatRubles, labelOf, numberOrDash } from '../../../lib/format';
import { DishArt } from '../../../components/dish-art';

/**
 * Рабочая область плана: генерация, сводка, дни с блюдами и правки.
 * Любая правка инвалидирует план, корзину и список покупок: сервер пересчитывает их вместе.
 */
export function PlanWorkspace() {
  const queryClient = useQueryClient();
  const api = getApi();

  const planQuery = useQuery({
    queryKey: queryKeys.plans.current,
    queryFn: () => api.plans.current(),
  });
  const retailersQuery = useQuery({ queryKey: queryKeys.retailers, queryFn: () => api.retailers.list() });
  const meQuery = useQuery({ queryKey: queryKeys.me, queryFn: () => api.users.me() });

  const [generateError, setGenerateError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const invalidatePlanScope = () => {
    void queryClient.invalidateQueries({ queryKey: PLAN_SCOPE });
    void queryClient.invalidateQueries({ queryKey: BASKET_SCOPE });
    void queryClient.invalidateQueries({ queryKey: SHOPPING_SCOPE });
  };

  const generate = useMutation({
    mutationFn: (input: { daysCount: number; householdSize: number; budgetRub: string; retailerCodes: string[] }) =>
      api.plans.generate({
        daysCount: input.daysCount,
        householdSize: input.householdSize,
        weeklyBudgetKopecks: rubToKopecks(input.budgetRub),
        retailerCodes: input.retailerCodes,
        allowDemoCatalogFallback: true,
        idempotencyKey: `web-plan-${Date.now()}`,
      }),
    onSuccess: (plan) => {
      setGenerateError(null);
      queryClient.setQueryData(queryKeys.plans.current, plan);
      invalidatePlanScope();
    },
    onError: (error) => setGenerateError(error),
  });

  const plan = planQuery.data ?? null;
  const retailers = retailersQuery.data?.retailers ?? [];

  return (
    <>
      <PageHeader
        title="План питания"
        subtitle="Ваше меню по дням. Порции и блюда можно менять."
        actions={
          plan ? (
            <Button
              tone="secondary"
              onClick={() => void invalidatePlanScope()}
            >
              Обновить
            </Button>
          ) : null
        }
      />

      {!meQuery.isPending && !retailersQuery.isPending && <details className="fold" key={plan?.id ?? 'new'} open={!plan}>
        <summary>{plan ? 'Настроить и пересобрать меню' : 'Параметры меню'}</summary>
      <GenerateCard
        defaults={{
          householdSize: meQuery.data?.preferences?.householdSize ?? null,
          budgetKopecks: meQuery.data?.preferences?.weeklyBudgetKopecks ?? null,
        }}
        retailers={retailers}
        preferred={meQuery.data?.preferences?.preferredRetailers ?? []}
        retailersLoading={retailersQuery.isPending}
        retailersError={retailersQuery.error}
        pending={generate.isPending}
        error={generateError ?? planQuery.error}
        onSubmit={(input) => void generate.mutate(input)}
        hasPlan={Boolean(plan)}
      /></details>}
      {meQuery.error ? <ApiErrorNotice error={meQuery.error}/> : null}

      {planQuery.isPending ? <Spinner text="Загружаем меню…" /> : null}
      {planQuery.error && !plan ? <ApiErrorNotice error={planQuery.error} /> : null}
      {!plan && !planQuery.isPending && !planQuery.error ? (
        <EmptyState title="Активного плана нет">
          <p>Заполните форму выше и нажмите «Собрать план». Сервер подберёт блюда под профиль, бюджет и выбранные сети.</p>
        </EmptyState>
      ) : null}

      {plan ? (
        <PlanSummary plan={plan} actionError={actionError} onChanged={invalidatePlanScope} onActionError={setActionError} />
      ) : null}
    </>
  );
}

function GenerateCard({
  defaults,
  retailers,
  preferred,
  retailersLoading,
  retailersError,
  pending,
  error,
  onSubmit,
  hasPlan,
}: {
  defaults: { householdSize: number | null; budgetKopecks: number | null };
  retailers: { code: string; nameRu: string; deliveryAvailable: boolean; deliveryFeeRub: number | null; minOrderRub: number | null }[];
  retailersLoading: boolean;
  preferred: string[];
  retailersError: unknown;
  pending: boolean;
  error: unknown;
  onSubmit: (input: { daysCount: number; householdSize: number; budgetRub: string; retailerCodes: string[] }) => void;
  hasPlan: boolean;
}) {
  const [daysCount, setDaysCount] = useState('7');
  const [householdSize, setHouseholdSize] = useState(String(defaults.householdSize ?? 1));
  const [budgetRub, setBudgetRub] = useState(String((defaults.budgetKopecks ?? 600000)/100));
  const [selected, setRetailerCodes] = useState(() => retailers.map(r=>r.code).filter(code=>!preferred.length || preferred.includes(code)));

  return (
    <Card
      title={hasPlan ? 'Пересобрать план' : 'Собрать план'}
      description="Начните с настроек профиля или измените их для этого меню."
      actions={
        <Button
          disabled={pending || retailersLoading || !selected.length || +daysCount<1 || +daysCount>14 || +householdSize<1 || +householdSize>12 || +budgetRub<=0}
          onClick={() => onSubmit({ daysCount: Number(daysCount), householdSize: Number(householdSize), budgetRub, retailerCodes: selected })}
        >
          {pending ? 'Собираем…' : hasPlan ? 'Пересобрать план' : 'Собрать план'}
        </Button>
      }
    >
      {retailersError ? <ApiErrorNotice error={retailersError} /> : null}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Дней (1–14)">
          <TextInput type="number" min={1} max={14} value={daysCount} onChange={(event) => setDaysCount(event.target.value)} />
        </Field>
        <Field label="Человек в домохозяйстве (1–12)">
          <TextInput type="number" min={1} max={12} value={householdSize} onChange={(event) => setHouseholdSize(event.target.value)} />
        </Field>
        <Field label="Недельный бюджет, ₽">
          <TextInput type="number" min={0} step={50} value={budgetRub} onChange={(event) => setBudgetRub(event.target.value)} />
        </Field>
      </div>

      <div>
        <p className="mb-1 text-sm font-medium">Какие сети сравнить</p>
        {retailersLoading ? <Spinner text="Загружаем магазины…" /> : null}
        {retailersError ? null : retailers.length === 0 ? (
          <Alert tone="warn">Пока нет доступных сетей. Попробуйте позже.</Alert>
        ) : (
          <div className="flex flex-wrap gap-2">
            {retailers.map((retailer) => {
              const active = selected.includes(retailer.code);
              return (
                <button
                  key={retailer.code}
                  type="button"
                  className={`rounded-lg border px-3 py-2 text-left text-sm ${
                    active ? 'border-teal-700 bg-teal-50' : 'border-slate-300 bg-white hover:bg-slate-50'
                  }`}
                  onClick={() =>
                    setRetailerCodes((current) => {
                       const base = current;
                      return base.includes(retailer.code) ? base.filter((code) => code !== retailer.code) : [...base, retailer.code];
                    })
                  }
                >
                  <span className="block font-medium">{retailer.nameRu}</span>
                  <span className="block text-xs text-slate-600">
                    доставка {retailer.deliveryAvailable ? formatRubles((retailer.deliveryFeeRub ?? 0) * 100) : 'нет'}, минимум{' '}
                    {formatRubles((retailer.minOrderRub ?? 0) * 100)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {selected.length === 0 && retailers.length > 0 ? (
          <p className="mt-1 text-xs text-slate-500">Выберите хотя бы одну сеть для сравнения.</p>
        ) : null}
      </div>

      <p className="text-xs text-slate-500">Если используются демонстрационные цены, в результате будет отметка.</p>

      {error ? <ApiErrorNotice error={error} /> : null}
    </Card>
  );
}

function PlanSummary({
  plan,
  actionError,
  onChanged,
  onActionError,
}: {
  plan: PlanViewDto;
  actionError: unknown;
  onChanged: () => void;
  onActionError: (error: unknown) => void;
}) {
  const [archiveError, setArchiveError] = useState<unknown>(null);
  const [dayIndex, setDayIndex] = useState(0);
  const queryClient = useQueryClient();
  const api = getApi();

  const archive = useMutation({
    mutationFn: () => api.plans.archive(plan.id),
    onSuccess: () => {
      setArchiveError(null);
      void queryClient.invalidateQueries({ queryKey: PLAN_SCOPE });
    },
    onError: (error) => setArchiveError(error),
  });

  return (
    <>
      <details className="fold"><summary>Сводка и настройки · {plan.daysCount} дн. · {plan.householdSize} чел.</summary>
      <Card title={`С ${formatDateRu(plan.startDate)}`}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Бюджет" value={formatRubles(plan.budgetKopecks)} hint={plan.usesDemoCatalog ? 'цены демо-каталога' : 'цены не из демо-каталога'} />
          <Stat
            label="Покрытие цели"
            value={plan.energyCoverage === null ? '—' : formatPercent(plan.energyCoverage, 0)}
            hint={plan.perPersonPerDay ? `${formatKcal(plan.perPersonPerDay.kcal)} на человека в сутки` : undefined}
          />
          <Stat label="КБЖУ рациона" value={plan.nutrition ? `${numberOrDash(plan.nutrition.total.kcal, ' ккал')}` : '—'} hint={plan.nutrition ? `${plan.nutrition.servings} порций всего` : undefined} />
          <Stat
            label="Время готовки"
            value={
              plan.cookMinutesPerDay.length > 0
                ? `${Math.max(...plan.cookMinutesPerDay.map((day) => day.minutes))} мин max`
                : '—'
            }
            hint={plan.cookMinutesPerDay.length > 0 ? `в среднем ${Math.round(plan.cookMinutesPerDay.reduce((sum, day) => sum + day.minutes, 0) / plan.cookMinutesPerDay.length)} мин в день` : undefined}
          />
        </div>

        <details className="fold"><summary>Пищевая ценность и точность расчёта</summary><TargetHonesty target={plan.target} />
        <NutritionFidelity nutrition={plan.nutrition} />
        <OptimalityNotice optimalGuaranteed={plan.optimalGuaranteed} /></details>
        {plan.warnings.length>0 && <details className="fold"><summary>Замечания к меню · {plan.warnings.length}</summary><WarningsList warnings={plan.warnings}/></details>}

        {actionError ? <ApiErrorNotice error={actionError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Link className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white" href="/app/basket">
            Пересчитать корзину
          </Link>
          <Link className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium" href="/app/recipes">
            Выбрать блюда
          </Link>
          <Button tone="secondary" disabled={archive.isPending} onClick={() => archive.mutate()}>
            {archive.isPending ? 'Архивируем…' : 'В архив'}
          </Button>
        </div>
        {archiveError ? <ApiErrorNotice error={archiveError} /> : null}
        {archive.data ? <Alert tone="ok">Меню отправлено в архив.</Alert> : null}
      </Card></details>
      <WarningsList warnings={plan.safetyNotices} title="Предупреждения безопасности" />
      <DemoCatalogNotice usesDemoCatalog={plan.usesDemoCatalog} />

      <Card title="Меню по дням" actions={<Link className="quiet-link" href="/app/basket">К закупке →</Link>}>
        <div className="day-rail" aria-label="Выберите день">{plan.days.map((day,i)=><button type="button" key={day.dayIndex} aria-pressed={i===Math.min(dayIndex,plan.days.length-1)} onClick={()=>setDayIndex(i)}>День {day.dayIndex+1}</button>)}</div>
        {plan.days.filter((_,i)=>i===Math.min(dayIndex,plan.days.length-1)).map((day) => (
          <div key={day.dayIndex} className="rounded-lg border border-slate-200 p-3">
            <p className="mb-2 text-sm font-semibold">
              День {day.dayIndex + 1} · {formatDateRu(day.date)}
            </p>
            {day.meals.length === 0 ? (
              <p className="text-sm text-slate-600">В этот день приёмов нет: их убрали или генератор не поставил.</p>
            ) : (
              <div className="space-y-2">
                {day.meals.map((meal) => (
                  <MealRow key={meal.id} meal={meal} onChanged={onChanged} onActionError={onActionError} />
                ))}
              </div>
            )}
          </div>
        ))}
      </Card>

      <RejectedCandidates plan={plan} />
    </>
  );
}

function MealRow({
  meal,
  onChanged,
  onActionError,
}: {
  meal: PlannedMealDto;
  onChanged: () => void;
  onActionError: (error: unknown) => void;
}) {
  const api = getApi();
  const [open, setOpen] = useState(false);
  const [substituteFor, setSubstituteFor] = useState<string | null>(null);
  const [ingredientSearch, setIngredientSearch] = useState('');

  // Замена блюда: сервер отдаёт только рецепты, проходящие фильтры пользователя
  // (ограничения, нелюбимые продукты, сложность) того же приёма пищи.
  const alternatives = useQuery({
    queryKey: ['plan-meal-alternatives', meal.id],
    queryFn: () => api.plans.mealAlternatives(meal.id),
    enabled: open,
  });

  const recipeCard = useQuery({
    queryKey: queryKeys.recipes.bySlug(meal.recipe.slug),
    queryFn: () => api.recipes.bySlug(meal.recipe.slug),
    enabled: open,
  });

  const ingredients = useQuery({
    queryKey: queryKeys.reference.ingredients(`${meal.id}:${ingredientSearch}`),
    queryFn: () => api.reference.ingredients({ q: ingredientSearch || undefined, limit: 30 }),
    enabled: substituteFor !== null,
  });

  const servings = useMutation({
    mutationFn: (value: number) => api.plans.setServings({ mealId: meal.id, servings: value }),
    onSuccess: onChanged,
    onError: onActionError,
  });

  const replace = useMutation({
    mutationFn: (recipeId: string) => api.plans.replaceMeal({ mealId: meal.id, recipeId, excludeRecipeIds: [] }),
    onSuccess: onChanged,
    onError: onActionError,
  });

  const exclude = useMutation({
    mutationFn: () => api.plans.excludeMeal({ mealId: meal.id }),
    onSuccess: onChanged,
    onError: onActionError,
  });

  const substitute = useMutation({
    mutationFn: (input: { recipeIngredientId: string; ingredientId: string }) =>
      api.plans.substituteIngredient({ mealId: meal.id, ...input }),
    onSuccess: onChanged,
    onError: onActionError,
  });

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-3"><DishArt category={meal.recipe.category} slug={meal.recipe.slug} size="sm"/><div><p className="eyebrow">{labelOf('mealType',meal.mealType)}</p><p className="font-serif text-xl">{meal.recipe.titleRu}</p></div></div>
          <p className="text-xs text-slate-600">
            {recipeCategoryLabel(meal.recipe.category)} · {meal.recipe.cuisine} · {labelOf('difficulty', meal.recipe.difficulty)} ·{' '}
            готовка {formatMinutes(meal.recipe.cookMinutes)}, подготовка {formatMinutes(meal.recipe.prepMinutes)} · в плане {meal.minutes} мин
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {meal.isManual && <Badge tone="info">Ваш выбор</Badge>}
          <div className="flex items-center gap-1">
            <Button
              tone="secondary"
              disabled={servings.isPending || meal.servings <= 1}
              onClick={() => servings.mutate(meal.servings - 1)}
            >
              −1
            </Button>
            <span className="min-w-16 text-center text-sm font-medium">{servings.data?.servings ?? meal.servings} порц.</span>
            <Button tone="secondary" disabled={servings.isPending || meal.servings >= 20} onClick={() => servings.mutate(meal.servings + 1)}>
              +1
            </Button>
          </div>
          <Button tone="secondary" onClick={() => setOpen((value) => !value)}>
            {open ? 'Свернуть' : 'Изменить блюдо'}
          </Button>
        </div>
      </div>

      {meal.excludeReason ? <Alert tone="warn">Приём исключён: {meal.excludeReason}</Alert> : null}
      {servings.error ? <ApiErrorNotice error={servings.error} /> : null}
      {exclude.error ? <ApiErrorNotice error={exclude.error} /> : null}
      {exclude.data ? <Alert tone="ok">Приём убран. Пересчитайте корзину.</Alert> : null}

      {open ? (
        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <Button tone="secondary" disabled={exclude.isPending} onClick={() => exclude.mutate()}>Убрать приём</Button>
          <p className="text-sm font-medium">Доступные замены: только подходящие вам блюда этого приёма пищи</p>
          {alternatives.isPending ? <Spinner text="Подбираем замены…" /> : null}
          {alternatives.error ? <ApiErrorNotice error={alternatives.error} /> : null}
          {alternatives.data && alternatives.data.length === 0 ? (
            <Alert tone="warn">
              Пока нет подходящей замены для этого приёма пищи.
            </Alert>
          ) : null}
          {alternatives.data && alternatives.data.length > 0 ? (
            <ul className="space-y-2">
              {alternatives.data.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-sm">
                  <div className="flex items-center gap-2">
                    <DishArt category={item.category} size="sm" />
                    <div>
                      <p className="font-medium">{item.titleRu}</p>
                      <p className="text-xs text-slate-600">
                        {recipeCategoryLabel(item.category)} · {labelOf('difficulty', item.difficulty)} · готовка {formatMinutes(item.cookMinutes)}
                      </p>
                    </div>
                  </div>
                  <Button disabled={replace.isPending} onClick={() => replace.mutate(item.id)}>
                    Заменить
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {replace.data ? (
            <Alert tone="ok">
              Приём заменён на «{replace.data.titleRu}». Пересчитайте корзину.
            </Alert>
          ) : null}
          {replace.error ? <ApiErrorNotice error={replace.error} /> : null}

          <div>
             <p className="mb-1 text-sm font-medium">Ингредиенты блюда и замена</p>
             {recipeCard.isPending ? <Spinner text="Открываем рецепт…" /> : null}
            {recipeCard.error ? <ApiErrorNotice error={recipeCard.error} /> : null}
            {recipeCard.data ? (
              <ul className="space-y-2">
                {recipeCard.data.ingredients.map((ingredient) => (
                  <li key={ingredient.id} className="rounded-lg border border-slate-200 bg-white p-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <span className="font-medium">{ingredient.nameRu}</span> · {ingredient.quantity} {ingredient.unit}
                        {ingredient.isOptional ? ' (необязательный)' : ''}
                      </span>
                      <Button tone="secondary" onClick={() => setSubstituteFor(substituteFor === ingredient.id ? null : ingredient.id)}>
                        {substituteFor === ingredient.id ? 'Скрыть варианты' : 'Заменить ингредиент'}
                      </Button>
                    </div>
                    {substituteFor === ingredient.id ? (
                      <div className="mt-2 space-y-2">
                        <TextInput
                           placeholder="Название ингредиента"
                          value={ingredientSearch}
                          onChange={(event) => setIngredientSearch(event.target.value)}
                        />
                        {ingredients.error ? <ApiErrorNotice error={ingredients.error} /> : null}
                        {ingredients.data && ingredients.data.length === 0 ? (
                          <p className="text-xs text-slate-600">Справочник не вернул ингредиентов по этому запросу.</p>
                        ) : null}
                        {ingredients.data ? (
                          <div className="flex flex-wrap gap-2">
                            {ingredients.data
                              .filter((candidate) => candidate.id !== ingredient.ingredientId)
                              .map((candidate: IngredientRefDto) => (
                                <Button
                                  key={candidate.id}
                                  tone="secondary"
                                  disabled={substitute.isPending}
                                  onClick={() =>
                                    substitute.mutate({ recipeIngredientId: ingredient.id, ingredientId: candidate.id })
                                  }
                                >
                                  {candidate.nameRu}
                                </Button>
                              ))}
                          </div>
                        ) : null}
                        {substitute.error ? <ApiErrorNotice error={substitute.error} /> : null}
                         {substitute.data ? <Alert tone="ok">Замена сохранена: {substitute.data.nameRu}.</Alert> : null}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function RejectedCandidates({ plan }: { plan: PlanViewDto }) {
  const [open, setOpen] = useState(false);
  const rejected = useMemo(() => plan.rejectedCandidatesSample, [plan.rejectedCandidatesSample]);
  const log = plan.decisionLogSample;

  if (rejected.length === 0 && log.length === 0) return null;

  return (
    <Card
      title="Почему выбраны эти блюда"
      description="Примеры решений с учётом ваших настроек."
      actions={
        <Button tone="secondary" onClick={() => setOpen((value) => !value)}>
          {open ? 'Свернуть' : 'Показать детали'}
        </Button>
      }
    >
      {!open ? <p className="text-sm text-slate-600">Отказов в выборке: {rejected.length}. Записей решений: {log.length}.</p> : null}
      {open ? (
        <>
          {log.length > 0 ? (
            <ul className="list-disc pl-5 text-sm text-slate-700">
              {log.map((entry) => (
                <li key={`${entry.subjectType}-${entry.subjectId}-${entry.code}`}>
                  {entry.messageRu}
                </li>
              ))}
            </ul>
          ) : null}
          {rejected.length > 0 ? (
            <details className="text-sm text-slate-700">
              <summary>Отклонённые кандидаты ({rejected.length})</summary>
              <ul className="mt-2 list-disc pl-5">
                {rejected.map((entry) => (
                  <li key={`${entry.slot}-${entry.dayIndex}-${entry.recipeId}`}>
                    День {entry.dayIndex + 1}, {labelOf('mealType',entry.slot)}: {entry.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

function rubToKopecks(value: string): number {
  const rubles = Number(value);
  return Number.isFinite(rubles) ? Math.round(rubles * 100) : 0;
}
