'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type RecipeListItemDto } from '@nutriweek/api-client';

import { Alert, ApiErrorNotice, Badge, Button, Card, EmptyState, Field, PageHeader, Select, Spinner, TextInput } from '../../../components/ui';
import { getApi } from '../../../lib/client-api';
import { RECIPE_CATEGORIES, asRecipeCategory, recipeCategoryLabel } from '../../../lib/recipe-labels';
import { RECIPE_SCOPE, queryKeys } from '../../../lib/query-keys';
import { formatMinutes, numberOrDash } from '../../../lib/format';
import { DishArt } from '../../../components/dish-art';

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
  const [page, setPage] = useState(1);
  const [external, setExternal] = useState(false);

  const search = useQuery({
    queryKey: queryKeys.recipes.search(`${submittedQ}:${category}:${maxCookMinutes}:${page}`),
    queryFn: () =>
      api.recipes.search({
        q: submittedQ || undefined,
        category: category ? asRecipeCategory(category) : undefined,
        maxCookMinutes: maxCookMinutes ? Number(maxCookMinutes) : undefined,
        page, pageSize: 12,
      }),
  });

  const items = search.data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Блюда"
        subtitle="Откройте рецепт, чтобы посмотреть состав, шаги приготовления и источники пищевой ценности."
      />
      <div className="flex flex-wrap gap-2">
        <Button aria-pressed={!external} tone={external?'secondary':'primary'} onClick={()=>setExternal(false)}>Для моего меню</Button>
        <Button aria-pressed={external} tone={external?'primary':'secondary'} onClick={()=>setExternal(true)}>Рецепты MedlinePlus ↗</Button>
      </div>
      {external ? <PublisherShelf/> : <>
      <Card>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmittedQ(q.trim());
            setPage(1);
          }}
        >
          <div className="min-w-56 flex-1">
            <Field label="Что ищем">
              <TextInput placeholder="Например: каша" value={q} onChange={(event) => setQ(event.target.value)} />
            </Field>
          </div>
          <Field label="Категория">
            <Select value={category} onChange={(event) => {setCategory(event.target.value); setPage(1);}}>
              <option value="">Любая</option>
              {RECIPE_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {recipeCategoryLabel(value)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Время готовки">
            <Select value={maxCookMinutes} onChange={(event) => {setMaxCookMinutes(event.target.value); setPage(1);}}>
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

      {search.isPending ? <Spinner text="Ищем блюда…" /> : null}
      {search.error ? <ApiErrorNotice error={search.error} /> : null}

      {search.data ? (
        <>
          <p className="text-sm text-slate-600">Показано {items.length} из {search.data.total} блюд библиотеки.</p>
          {items.length === 0 ? (
            <EmptyState title="Блюд не нашлось">
              <p>Попробуйте другое название или снимите фильтры.</p>
            </EmptyState>
          ) : (
            <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => (
                <RecipeCard key={item.id} item={item} />
              ))}
            </div>
          )}
          {search.data.total > 12 && <div className="flex items-center justify-center gap-3">
            <Button tone="secondary" disabled={page===1} onClick={()=>setPage(page-1)}>Назад</Button>
            <span>{page} / {Math.ceil(search.data.total/12)}</span>
            <Button tone="secondary" disabled={page*12>=search.data.total} onClick={()=>setPage(page+1)}>Дальше</Button>
          </div>}
        </>
      ) : null}
      </>}
    </>
  );
}

function RecipeCard({ item }: { item: RecipeListItemDto }) {
  const queryClient = useQueryClient();
  const api = getApi();
  const [excludeOpen, setExcludeOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const detail = useQuery({ queryKey:queryKeys.recipes.bySlug(item.slug), queryFn:()=>api.recipes.bySlug(item.slug), enabled:open });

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
    <Card>
      <DishArt category={item.category} slug={item.slug} size="cover"/>
      <p className="eyebrow">{recipeCategoryLabel(item.category)} · {formatMinutes(item.cookMinutes + item.prepMinutes)}</p>
      <h2 className="font-serif text-2xl leading-tight">{item.titleRu}</h2>
      <p className="text-sm">{item.nutritionExact?'':'≈ '}{numberOrDash(item.nutritionPerServing.kcal, ' ккал')} / порция</p>
      {item.slug.startsWith('foodhero-') && <Badge>По материалам MedlinePlus</Badge>}

      {item.safeForUser === false ? <Alert tone="danger">Не подходит вам: {item.unsafeReasons.join('; ')}</Alert> : null}
      {item.safeForUser === null ? <p className="text-xs text-slate-500">Отметка «подходит вам» появится после заполнения профиля.</p> : null}

      {favourite.error ? <ApiErrorNotice error={favourite.error} /> : null}
      {favourite.data ? <Alert tone="ok">Добавлено в избранное.</Alert> : null}
      {exclude.error ? <ApiErrorNotice error={exclude.error} /> : null}
      {exclude.data ? <Alert tone="ok">Блюдо исключено: генератор больше не предложит его в рационе.</Alert> : null}

      <Button tone="secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Свернуть рецепт':'Открыть рецепт'}</Button>
      {open && <div className="space-y-3 text-sm">
        {detail.isPending && <Spinner text="Открываем рецепт…"/>}
        {detail.error ? <ApiErrorNotice error={detail.error}/> : null}
        {detail.data && <>
          <p>{detail.data.descriptionRu}</p>
          <p><b>На порцию:</b> Б {item.nutritionPerServing.proteinG} г · Ж {item.nutritionPerServing.fatG} г · У {item.nutritionPerServing.carbsG} г</p>
          <h3 className="font-semibold">Ингредиенты · {item.servingsDefault} порц.</h3>
          <ul>{detail.data.ingredients.map(i=><li className="flex justify-between gap-2 border-b border-slate-200 py-1" key={i.id}>{i.nameRu}<span>{i.quantity} {i.unit}</span></li>)}</ul>
          <ol className="list-decimal space-y-1 pl-5">{detail.data.steps.map(s=><li key={s.position}>{s.textRu}</li>)}</ol>
          <details className="fold"><summary>Откуда взяты КБЖУ</summary>
            <p>Расчёт по массе продуктов в этом рецепте. Сорт, марка и способ приготовления влияют на результат.</p>
            <ul className="mt-2 space-y-1 text-xs">{detail.data.ingredients.map(i=><li key={i.id}>{i.nameRu} — {i.nutritionSource ?? 'нет данных'}</li>)}</ul>
            {detail.data.original && <p className="mt-2">У оригинала <a className="underline" href={detail.data.original.url} target="_blank" rel="noreferrer">{detail.data.original.title} ↗</a> на порцию: {detail.data.original.kcal} ккал, Б {detail.data.original.proteinG} / Ж {detail.data.original.fatG} / У {detail.data.original.carbsG} г. Состав и размер порции в адаптации могут отличаться.</p>}
          </details>
        </>}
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
          <Field label="Причина (необязательно)" hint="2–200 символов: почему вы исключаете блюдо.">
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
      </div>}
    </Card>
  );
}

function PublisherShelf() {
  const [section, setSection] = useState('breakfast');
  const query = useQuery({queryKey:['publisher',section],queryFn:()=>getApi().recipes.publisher(section),retry:false});
  return <Card title="Из библиотеки MedlinePlus" description="Свежая подборка на английском. Состав и пищевая ценность — на сайте автора. Эти блюда не проверены по вашему профилю и не включаются в план автоматически.">
    <Field label="Раздел"><Select value={section} onChange={e=>setSection(e.target.value)}>
      <option value="breakfast">Завтраки</option><option value="soups">Супы</option><option value="salads">Салаты</option><option value="dinner">Ужины</option>
    </Select></Field>
    {query.isPending && <Spinner text="Открываем подборку…"/>}
    {query.error && <Alert tone="warn">Не удалось загрузить подборку. <button className="underline" onClick={()=>void query.refetch()}>Повторить</button></Alert>}
    {query.data && <><p className="text-sm text-slate-600">{query.data.stale?'Источник недоступен. Сохранено':'Обновлено'} {new Date(query.data.fetchedAt).toLocaleDateString('ru-RU')} · {query.data.items.length} рецептов</p>
      <ul className="grid gap-x-6 sm:grid-cols-2">{query.data.items.map(i=><li key={i.url}><a href={i.url} target="_blank" rel="noreferrer" className="flex justify-between gap-2 border-b border-slate-200 py-3 text-sm hover:underline" lang="en">{i.title}<span aria-hidden>↗</span></a></li>)}</ul></>}
  </Card>;
}
