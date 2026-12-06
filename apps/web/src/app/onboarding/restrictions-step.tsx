'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Alert, ApiErrorNotice, Button, Card, Field, Select, TextInput } from '../../components/ui';
import { getApi } from '../../lib/client-api';
import { ENUM_OPTIONS, knownOnly } from '../../lib/enums';
import { queryKeys } from '../../lib/query-keys';
import type { StepProps } from './types';

const SEVERITIES = ['MILD', 'MODERATE', 'SEVERE'] as const;
const SEVERITY_LABELS: Record<(typeof SEVERITIES)[number], string> = {
  MILD: 'Лёгкая реакция',
  MODERATE: 'Средняя реакция',
  SEVERE: 'Тяжёлая реакция',
};

/** Шаг 3 мастера: аллергии и ограничения питания. */
export function RestrictionsStep({ data, saved, goBack, goNext }: StepProps) {
  const queryClient = useQueryClient();
  const knownAllergens = data.allergens;

  const [allergenIds, setAllergenIds] = useState<string[]>(data.snapshot.allergens.map((item) => item.allergenId));
  const [severities, setSeverities] = useState<Record<string, string>>(
    Object.fromEntries(data.snapshot.allergens.map((item) => [item.allergenId, item.severity])),
  );
  const [restrictionCodes, setRestrictionCodes] = useState<string[]>(data.snapshot.restrictions.map((item) => item.code));
  const [personalExclusions, setPersonalExclusions] = useState<string[]>(data.snapshot.personalExclusions ?? []);

  const selectedAllergens = knownAllergens.filter((item) => allergenIds.includes(item.id));

  const mutation = useMutation({
    mutationFn: () =>
      getApi().users.saveRestrictions({
        allergenIds,
        allergenSeverities: selectedAllergens.map((allergen) => ({
          allergenId: allergen.id,
          severity: (severities[allergen.id] ?? 'MODERATE') as SeverityValue,
        })),
        restrictionCodes: knownOnly(ENUM_OPTIONS.restrictionKinds, restrictionCodes),
        personalExclusions: personalExclusions.map((value) => value.trim()).filter((value) => value.length >= 2),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      saved('Аллергии и ограничения сохранены.');
    },
  });

  if (mutation.error) return <ApiErrorNotice error={mutation.error} />;

  return (
    <Card
      title="Аллергии и ограничения"
      description="Планировщик жёстко исключает блюда с выбранными аллергенами; ограничения питания сужают подбор."
    >
      <Alert tone="info">
        <p>
          Если аллергий и ограничений нет — ничего не отмечайте и просто продолжайте: пустой список это нормальный
          ответ.
        </p>
      </Alert>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Аллергены</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {knownAllergens.map((allergen) => (
            <label key={allergen.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={allergenIds.includes(allergen.id)}
                onChange={() =>
                  setAllergenIds((current) =>
                    current.includes(allergen.id) ? current.filter((id) => id !== allergen.id) : [...current, allergen.id],
                  )
                }
              />
              <span>
                {allergen.nameRu}
                {allergen.descriptionRu ? <span className="block text-xs text-slate-500">{allergen.descriptionRu}</span> : null}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {selectedAllergens.length > 0 ? (
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Степень реакции по выбранным аллергенам</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {selectedAllergens.map((allergen) => (
              <label key={allergen.id} className="text-sm">
                <span className="mb-1 block">{allergen.nameRu}</span>
                <Select
                  value={severities[allergen.id] ?? allergen.severity}
                  onChange={(event) => setSeverities((current) => ({ ...current, [allergen.id]: event.target.value }))}
                >
                  {SEVERITIES.map((value) => (
                    <option key={value} value={value}>
                      {SEVERITY_LABELS[value]}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Ограничения питания</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {data.restrictionRefs.map((item) => (
            <label key={item.code} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={restrictionCodes.includes(item.code)}
                onChange={() =>
                  setRestrictionCodes((current) =>
                    current.includes(item.code) ? current.filter((code) => code !== item.code) : [...current, item.code],
                  )
                }
              />
              <span>
                {item.nameRu}
                <span className="block text-xs text-slate-500">
                  {item.isHard ? 'жёсткое ограничение: блюдо исключается полностью' : 'мягкое: планировщик старается избегать'}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <ExclusionsCombobox values={personalExclusions} onChange={setPersonalExclusions} />

      <div className="flex gap-2">
        <Button type="button" tone="secondary" onClick={goBack}>
          Назад
        </Button>
        <Button type="button" tone="secondary" onClick={goNext}>
          Пропустить
        </Button>
        <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending ? 'Сохраняем...' : 'Сохранить и дальше'}
        </Button>
      </div>
    </Card>
  );
}

/**
 * Личные исключения: комбобокс с подсказками из справочника продуктов.
 * Начните печатать — список отфильтруется; можно добавить и своё название.
 */
function ExclusionsCombobox({ values, onChange }: { values: string[]; onChange: (next: string[]) => void }) {
  const [query, setQuery] = useState('');
  const suggestions = useQuery({
    queryKey: ['ingredient-suggestions', query],
    queryFn: () => getApi().reference.ingredients({ q: query.trim(), limit: 8 }),
    enabled: query.trim().length >= 2,
  });
  const items = suggestions.data ?? [];

  function add(text: string) {
    const trimmed = text.trim();
    if (trimmed.length < 2 || values.includes(trimmed)) {
      setQuery('');
      return;
    }
    onChange([...values, trimmed]);
    setQuery('');
  }

  return (
    <Field
      label="Личные исключения"
      hint="Продукты, которые вы не едите вне общих ограничений: начните печатать — появятся подсказки из справочника."
    >
      <div className="space-y-2">
        {values.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {values.map((value) => (
              <li key={value} className="flex items-center gap-2 rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-sm">
                {value}
                <button
                  type="button"
                  aria-label={`Убрать ${value}`}
                  className="text-slate-500 hover:text-rose-700"
                  onClick={() => onChange(values.filter((item) => item !== value))}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="relative max-w-md">
          <TextInput value={query} placeholder="Например: печень, перец…" onChange={(event) => setQuery(event.target.value)} />
          {query.trim().length >= 2 ? (
            <ul className="absolute z-10 mt-1 w-full rounded-lg border border-slate-200 bg-white shadow-lg">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left text-sm hover:bg-teal-50"
                    onClick={() => add(item.nameRu)}
                  >
                    {item.nameRu}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm text-teal-700 hover:bg-teal-50"
                  onClick={() => add(query)}
                >
                  Добавить «{query.trim()}» своим названием
                </button>
              </li>
            </ul>
          ) : null}
        </div>
      </div>
    </Field>
  );
}

/** Значение severity по контракту restrictionsSchema. */
type SeverityValue = (typeof SEVERITIES)[number];