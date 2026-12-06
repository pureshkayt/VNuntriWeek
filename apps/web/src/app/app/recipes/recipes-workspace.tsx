'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type RecipeListItemDto } from '@nutriweek/api-client';

import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, Field, PageHeader, Select, Spinner, TextInput } from '../../../components/ui';
import { getApi } from '../../../lib/client-api';
import { RECIPE_CATEGORIES, asRecipeCategory, recipeCategoryLabel } from '../../../lib/recipe-labels';
import { RECIPE_SCOPE, queryKeys } from '../../../lib/query-keys';
import { formatMinutes, formatPercent, labelOf, numberOrDash } from '../../../lib/format';

/**
 * Библиотека блюд: поиск GET /recipes (параметр `q`; параметра `query` у API нет —
 * контроллер сверен), категория — строковый query-параметр.
 * Макс. время готовки сервер в query не принимает (числовая схема отклоняет строку с 422 —
 * проверено на живом API), поэтому этот фильтр применяется к выдаче на странице, с пометкой.
 */
export function RecipesWorkspace() {
  const api = getApi();

  const [q, setQ] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');
  const [category, setCategory] = useState('');
  const [maxCookMinutes, setMaxCookMinutes] = useState('');

  const search = useQuery({
    queryKey: queryKeys.recipes.search(`${submittedQ}:${category}`),
    queryFn: () =>
      api.recipes.search({
        q: submittedQ || undefined,
        category: category ? asRecipeCategory(category) : undefined,
      }),
  });

  const limit = maxCookMinutes === '' ? null : Number(maxCookMinutes);
  const items = (search.data?.items ?? []).filter((item) => limit === null || item.cookMinutes <= limit);

  return (
    <>
      <PageHeader
        title="Блюда"
        subtitle="Поиск по библиотеке рецептов. Избранное и исключения — персональные: они влияют на подбор блюд при генерации плана."
      />

      <Card title="Поиск" description="GET /recipes?q=&category=. Избранное и исключения меняют будущие подборки рациона.">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmittedQ(q.trim());
          }}
        >
          <div className="min-w-56 flex-1">
            <Field label="Поисковый запрос (q)">
              <TextInput placeholder="Например: каша" value={q} onChange={(event) => setQ(event.target.value)} />
            </Field>
          </div>
          <Field label="Категория">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              <option value="">Любая</option>
              {RECIPE_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {recipeCategoryLabel(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Макс. время готовки" hint="Применяется на странице: сервер отклоняет это число в query (422).">
            <Select value={maxCookMinutes} onChange={(event) => setMaxCookMinutes(event.target.value)}>
              <option value="">Любое</option>
              <option value="15">до 15 мин</option>
              <option value="30">до 30 мин</option>
              <option value="45">до 45 мин</option>
              <option value="60">до 60 мин</option>
            </Select>
          </Field>
          <Button type="submit">Найти</Button>
        </form>
      </Card>

      {search.isPending ? <Spinner text="Ищем блюда (GET /recipes)…" /> : null}
      {search.error ? <ApiErrorNotice error={search.error} /> : null}

      {search.data ? (
        <>
          <p className="text-sm text-slate-600">
            API вернул {search.data.items.length} блюд из {search.data.total} (limit {search.data.limit}, offset {search.data.offset}).
            {limit !== null ? ` После фильтра по времени готовки показано ${items.length}.` : ''}
          </p>
          {items.length === 0 ? (
            <EmptyState title="Блюд не нашлось">
              <p>API не вернул блюд по этим условиям: измените запрос или снимите фильтры.</p>
            </EmptyState>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {items.map((item) => (
                <RecipeCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </>
      ) : null}
    </>
  );
}

function RecipeCard({ item }: { item: RecipeListItemDto }) {
  const queryClient = useQueryClient();
  const api = getApi();
  const [excludeOpen, setExcludeOpen] = useState(false);
  const [reason, setReason] = useState('');

  const favourite = useMutation({
    mutationFn: () => api.recipes.addFavourite(item.slug),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });

  const exclude = useMutation({
    mutationFn: () => api.recipes.exclude(item.slug, reason.trim().length >= 2 ? reason.trim() : undefined),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: RECIPE_SCOPE });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });

  return (
    <Card title={item.titleRu} description={`${recipeCategoryLabel(item.category)} · ${labelOf('cuisine', item.cuisine)} · ${item.servingsDefault} порц.`}>
      <p className="text-xs text-slate-600">
        Готовка {formatMinutes(item.cookMinutes)}, подготовка {formatMinutes(item.prepMinutes)} · сложность{' '}
        {labelOf('difficulty', item.difficulty)}
        {item.isVegan ? ' · веганское' : item.isVegetarian ? ' · вегетарианское' : ''}
      </p>

      <p className="text-sm">
        КБЖУ на порцию: {numberOrDash(item.nutritionPerServing.kcal, ' ккал')}, белки {numberOrDash(item.nutritionPerServing.proteinG, ' г')},
        жиры {numberOrDash(item.nutritionPerServing.fatG, ' г')}, углеводы {numberOrDash(item.nutritionPerServing.carbsG, ' г')}
      </p>

      {item.nutritionExact ? (
        <Badge tone="ok">КБЖУ посчитаны точно по составу</Badge>
      ) : (
        <Badge tone="warn">КБЖУ приблизительные: доля неточных ингредиентов {formatPercent(item.unknownShare, 1)}</Badge>
      )}

      {item.safeForUser === false ? <Alert tone="danger">Не подходит вам: {item.unsafeReasons.join('; ')}</Alert> : null}
      {item.safeForUser === null ? <p className="text-xs text-slate-500">Персональная проверка безопасности для этого ответа не выполнялась.</p> : null}

      {favourite.error ? <ApiErrorNotice error={favourite.error} /> : null}
      {favourite.data ? <Alert tone="ok">API добавил блюдо в избранное (идемпотентно).</Alert> : null}
      {exclude.error ? <ApiErrorNotice error={exclude.error} /> : null}
      {exclude.data ? <Alert tone="ok">Блюдо исключено из личного планирования: генератор его больше не предложит.</Alert> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={favourite.isPending} onClick={() => favourite.mutate()}>
          {favourite.isPending ? 'Добавляем…' : 'В избранное'}
        </Button>
        <Button tone="danger" disabled={exclude.isPending} onClick={() => setExcludeOpen((value) => !value)}>
          {excludeOpen ? 'Скрыть' : 'Исключить из планирования'}
        </Button>
      </div>

      {excludeOpen ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
          <Field label="Причина (необязательно, 2–200 символов)" hint="POST /recipes/:slug/exclude с телом { reason }.">
            <TextInput value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} placeholder="Например: не люблю грибы" />
          </Field>
          <Button
            tone="danger"
            disabled={exclude.isPending || (reason.trim().length > 0 && reason.trim().length < 2)}
            onClick={() => exclude.mutate()}
          >
            {exclude.isPending ? 'Исключаем…' : 'Исключить'}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}