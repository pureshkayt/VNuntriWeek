'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type IngredientRefDto, type PlannedMealDto, type PlanViewDto } from '@nutriweek/api-client';

import { DemoCatalogNotice, NutritionFidelity, OptimalityNotice, TargetHonesty, WarningsList } from '../../../components/data-honesty';
import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, Field, PageHeader, Select, Spinner, Stat, TextInput } from '../../../components/ui';
import { getApi } from '../../../lib/client-api';
import { RECIPE_CATEGORIES, asRecipeCategory, recipeCategoryLabel } from '../../../lib/recipe-labels';
import { BASKET_SCOPE, PLAN_SCOPE, SHOPPING_SCOPE, queryKeys } from '../../../lib/query-keys';
import { formatDateRu, formatKcal, formatMinutes, formatPercent, formatRubles, labelOf, numberOrDash } from '../../../lib/format';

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
        subtitle="Подбор блюд делает сервер. Мы показываем его ответ как есть: предупреждения, отказы кандидатов и точность КБЖУ."
        actions={
          plan ? (
            <Button
              tone="secondary"
              onClick={() => void invalidatePlanScope()}
            >
              Обновить план, корзину и список
            </Button>
          ) : null
        }
      />

      <GenerateCard
        defaults={{
          householdSize: meQuery.data?.preferences?.householdSize ?? null,
          budgetKopecks: meQuery.data?.preferences?.weeklyBudgetKopecks ?? null,
        }}
        retailers={retailers}
        retailersLoading={retailersQuery.isPending}
        retailersError={retailersQuery.error}
        pending={generate.isPending}
        error={generateError ?? planQuery.error}
        onSubmit={(input) => void generate.mutate(input)}
        hasPlan={Boolean(plan)}
      />

      {planQuery.isPending ? <Spinner text="Загружаем активный план (GET /plans/current)…" /> : null}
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
  retailersError: unknown;
  pending: boolean;
  error: unknown;
  onSubmit: (input: { daysCount: number; householdSize: number; budgetRub: string; retailerCodes: string[] }) => void;
  hasPlan: boolean;
}) {
  const [daysCount, setDaysCount] = useState('7');
  const [householdSize, setHouseholdSize] = useState(String(defaults.householdSize ?? 2));
  const [budgetRub, setBudgetRub] = useState(defaults.budgetKopecks === null ? '900' : String(Math.round(defaults.budgetKopecks / 100)));
  const [retailerCodes, setRetailerCodes] = useState<string[]>([]);

  const selected = retailerCodes.length > 0 ? retailerCodes : retailers.map((retailer) => retailer.code);

  return (
    <Card
      title={hasPlan ? 'Пересобрать план' : 'Собрать план'}
      description="POST /plans/generate с новым idempotencyKey: прежний план уходит в историю, активным становится новый."
      actions={
        <Button
          disabled={pending || retailersLoading || retailers.length === 0}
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
        <Field label="Недельный бюджет, ₽" hint="В API уходит в копейках.">
          <TextInput type="number" min={0} step={50} value={budgetRub} onChange={(event) => setBudgetRub(event.target.value)} />
        </Field>
      </div>

      <div>
        <p className="mb-1 text-sm font-medium">Сети для подбора (минимум одна)</p>
        {retailersLoading ? <Spinner text="Загружаем сети (GET /retailers)…" /> : null}
        {retailersError ? null : retailers.length === 0 ? (
          <Alert tone="warn">API не вернул ни одной сети: без хотя бы одной сети план не собрать.</Alert>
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
                      const base = current.length > 0 ? current : retailers.map((item) => item.code);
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
        {retailerCodes.length === 0 && retailers.length > 0 ? (
          <p className="mt-1 text-xs text-slate-500">Ничего не выбрано явно — запрос пойдёт по всем сетям, которые вернул API.</p>
        ) : null}
      </div>

      <Alert tone="info" title="Что делает сервер">
        <p>
          Демо-каталог разрешён как источник цен (allowDemoCatalogFallback: true). Если под ваши ограничения не найдётся ни одного
          безопасного блюда, API ответит «Не нашлось рецептов под ваши ограничения» — тогда расширьте список оборудования или снимите
          ограничения в профиле.
        </p>
      </Alert>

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
      <Card title={`План на ${plan.daysCount} дн. · ${plan.householdSize} чел.`} description={`id ${plan.id} · версия ${plan.version} · статус ${plan.status} · начало ${formatDateRu(plan.startDate)}`}>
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

        <DemoCatalogNotice usesDemoCatalog={plan.usesDemoCatalog} />
        <TargetHonesty target={plan.target} />
        <NutritionFidelity nutrition={plan.nutrition} />
        <OptimalityNotice optimalGuaranteed={plan.optimalGuaranteed} />
        <WarningsList warnings={plan.safetyNotices} title="Предупреждения безопасности" />
        <WarningsList warnings={plan.warnings} title="Что предупредил генератор" />

        {actionError ? <ApiErrorNotice error={actionError} /> : null}

        <div className="flex flex-wrap gap-2">
          <Link className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-medium text-white" href="/app/basket">
            Пересчитать корзину
          </Link>
          <Link className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium" href="/app/recipes">
            Выбрать блюда
          </Link>
          <Button tone="danger" disabled={archive.isPending} onClick={() => archive.mutate()}>
            {archive.isPending ? 'Архивируем…' : 'В архив'}
          </Button>
        </div>
        {archiveError ? <ApiErrorNotice error={archiveError} /> : null}
        {archive.data ? <Alert tone="ok">API подтвердил: план отправлен в архив ({"{"}archived: true{"}"}). Активный план можно собрать заново.</Alert> : null}
      </Card>

      <Card title={`Дни (${plan.days.length})`} description="Порции меняются здесь; замена блюда требует конкретного рецепта — сервер сам замену не подбирает.">
        {plan.days.map((day) => (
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
  const [recipeQuery, setRecipeQuery] = useState('');
  const [category, setCategory] = useState('');
  const [substituteFor, setSubstituteFor] = useState<string | null>(null);
  const [ingredientSearch, setIngredientSearch] = useState('');

  const recipes = useQuery({
    queryKey: queryKeys.recipes.search(`${meal.id}:${recipeQuery}:${category}`),
    queryFn: () => api.recipes.search({ q: recipeQuery || undefined, category: category ? asRecipeCategory(category) : undefined }),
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
          <p className="text-sm font-semibold">
            {labelOf('mealType', meal.mealType)}: {meal.recipe.titleRu}
          </p>
          <p className="text-xs text-slate-600">
            {recipeCategoryLabel(meal.recipe.category)} · {meal.recipe.cuisine} · {labelOf('difficulty', meal.recipe.difficulty)} ·{' '}
            готовка {formatMinutes(meal.recipe.cookMinutes)}, подготовка {formatMinutes(meal.recipe.prepMinutes)} · в плане {meal.minutes} мин
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={meal.isManual ? 'info' : 'neutral'}>{meal.isManual ? 'подобрано вручную' : 'подобрано сервером'}</Badge>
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
            {open ? 'Свернуть' : 'Заменить блюдо'}
          </Button>
          <Button tone="danger" disabled={exclude.isPending} onClick={() => exclude.mutate()}>
            Убрать приём
          </Button>
        </div>
      </div>

      {meal.excludeReason ? <Alert tone="warn">Приём исключён: {meal.excludeReason}</Alert> : null}
      {servings.error ? <ApiErrorNotice error={servings.error} /> : null}
      {exclude.error ? <ApiErrorNotice error={exclude.error} /> : null}
      {exclude.data ? <Alert tone="ok">Приём убран ({`recipeId: ${exclude.data.recipeId}`}). Пересчитайте корзину.</Alert> : null}

      {open ? (
        <div className="mt-3 space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <Alert tone="info">
            <p>
              Сервер не подбирает замену сам: <span className="font-mono text-xs">POST /plans/meals/replace</span> без recipeId отвечает
              404 «Нужен recipeId: автоматический подбор замены выполняется при генерации рациона». Выберите блюдо из списка.
            </p>
          </Alert>

          <div className="flex flex-wrap gap-2">
            <TextInput
              placeholder="Поиск блюда (q)"
              value={recipeQuery}
              onChange={(event) => setRecipeQuery(event.target.value)}
              className="max-w-60"
            />
            <Select value={category} onChange={(event) => setCategory(event.target.value)} className="max-w-48">
              <option value="">Любая категория</option>
              {RECIPE_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {recipeCategoryLabel(value)}
                </option>
              ))}
            </Select>
          </div>

          {recipes.error ? <ApiErrorNotice error={recipes.error} /> : null}
          {recipes.isPending ? <Spinner text="Ищем блюда (GET /recipes)…" /> : null}
          {recipes.data && recipes.data.items.length === 0 ? <Alert tone="warn">API не нашёл блюд по этому запросу.</Alert> : null}
          {recipes.data ? (
            <ul className="space-y-2">
              {recipes.data.items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2 text-sm">
                  <div>
                    <p className="font-medium">{item.titleRu}</p>
                    <p className="text-xs text-slate-600">
                      {recipeCategoryLabel(item.category)} · {item.servingsDefault} порц. · {formatMinutes(item.cookMinutes)} · КБЖУ{' '}
                      {item.nutritionExact ? 'точные' : 'приблизительные'}
                    </p>
                    {!item.safeForUser && item.unsafeReasons.length > 0 ? (
                      <p className="text-xs text-rose-700">Не подходит вам: {item.unsafeReasons.join('; ')}</p>
                    ) : null}
                  </div>
                  <Button disabled={replace.isPending} onClick={() => replace.mutate(item.id)}>
                    Поставить вместо этого приёма
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
          {recipes.data ? (
            <p className="text-xs text-slate-500">
              API вернул {recipes.data.items.length} блюд из {recipes.data.total}: пагинацию в запросе он не поддерживает.
            </p>
          ) : null}
          {replace.data ? (
            <Alert tone="ok">
              Приём заменён на «{replace.data.titleRu}» (isManual: {String(replace.data.isManual)}). Обновите корзину.
            </Alert>
          ) : null}
          {replace.error ? <ApiErrorNotice error={replace.error} /> : null}

          <div>
            <p className="mb-1 text-sm font-medium">Ингредиенты блюда и замена</p>
            {recipeCard.isPending ? <Spinner text="Читаем карточку блюда (GET /recipes/:slug)…" /> : null}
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
                          placeholder="Поиск ингредиента (GET /reference/ingredients?q=)"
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
                        {substitute.data ? <Alert tone="ok">API записал замену: {substitute.data.nameRu}.</Alert> : null}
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
      title="Как выбирал сервер"
      description="Отказые кандидаты и журнал решений — sample из ответа API, не полный список."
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
                  <span className="font-mono text-xs">{entry.code}</span>: {entry.messageRu}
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
                    день {entry.dayIndex + 1}, {entry.slot}: {entry.reason} (recipeId {entry.recipeId})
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
