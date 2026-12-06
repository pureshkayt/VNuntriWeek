'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { getApi } from '../lib/client-api';
import { labelOf } from '../lib/format';
import { queryKeys } from '../lib/query-keys';
import { ApiErrorNotice, Field, TextInput } from './ui';

/**
 * Выбор ингредиентов по справочнику GET /reference/ingredients.
 * Имена сохранённых ранее id API обратно не отдаёт: показываем id, если имя не найдено поиском.
 */
export function IngredientPicker({
  label,
  hint,
  ids,
  onChange,
}: {
  label: string;
  hint?: string;
  ids: readonly string[];
  onChange: (next: string[]) => void;
}) {
  const [term, setTerm] = useState('');
  const [knownNames, setKnownNames] = useState<Record<string, string>>({});

  const search = useQuery({
    queryKey: queryKeys.reference.ingredients(term),
    queryFn: () => getApi().reference.ingredients({ ...(term.trim() ? { q: term.trim() } : {}), limit: 20 }),
  });

  const add = (id: string, nameRu: string) => {
    setKnownNames((current) => ({ ...current, [id]: nameRu }));
    if (!ids.includes(id)) onChange([...ids, id]);
  };

  return (
    <div className="space-y-2">
      <Field label={label} hint={hint}>
        <TextInput value={term} onChange={(event) => setTerm(event.target.value)} placeholder="поиск по названию" />
      </Field>

      <ul className="flex flex-wrap gap-1.5">
        {ids.map((id) => (
          <li key={id} className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-2 py-1 text-xs">
            <span>{knownNames[id] ?? `ид ${id.slice(0, 8)} — имя API не вернул`}</span>
            <button type="button" className="text-rose-700" onClick={() => onChange(ids.filter((item) => item !== id))}>
              убрать
            </button>
          </li>
        ))}
        {ids.length === 0 ? <li className="text-xs text-slate-500">ничего не выбрано</li> : null}
      </ul>

      {search.error ? <ApiErrorNotice error={search.error} /> : null}
      {search.isPending ? <p className="text-xs text-slate-500">Ищем ингредиенты в справочнике API...</p> : null}

      {search.data ? (
        <ul className="grid gap-1 sm:grid-cols-2">
          {search.data.map((ingredient) => (
            <li key={ingredient.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1 text-sm">
              <span>
                {ingredient.nameRu}
                <span className="block text-xs text-slate-500">
                  {ingredient.category} · КБЖУ:{' '}
                  {ingredient.nutrition
                    ? `${ingredient.nutrition.kcal} ккал, ${labelOf('confidence', ingredient.nutrition.confidence)}`
                    : 'нет данных'}
                </span>
              </span>
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                onClick={() => add(ingredient.id, ingredient.nameRu)}
              >
                добавить
              </button>
            </li>
          ))}
          {search.data.length === 0 ? <li className="text-xs text-slate-500">Справочник не нашёл совпадений.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
