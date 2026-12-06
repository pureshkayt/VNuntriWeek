'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { CheckboxGroup, TextListField } from '../../components/forms';
import { Alert, ApiErrorNotice, Button, Card, Select } from '../../components/ui';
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

/** Шаг 3 мастера: аллергии и ограничения — PUT /users/me/restrictions. */
export function RestrictionsStep({ data, saved, goBack, goNext }: StepProps) {
  const queryClient = useQueryClient();
  const knownAllergens = data.allergens;

  const [allergenIds, setAllergenIds] = useState<string[]>(data.snapshot.allergens.map((item) => item.allergenId));
  const [severities, setSeverities] = useState<Record<string, string>>(
    Object.fromEntries(data.snapshot.allergens.map((item) => [item.allergenId, item.severity])),
  );
  const [restrictionCodes, setRestrictionCodes] = useState<string[]>(data.snapshot.restrictions.map((item) => item.code));
  const [personalExclusions, setPersonalExclusions] = useState<string[]>([]);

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
    <Card title="Аллергии и ограничения" description="Справочник аллергенов и ограничений загружен из GET /reference.">
      <Alert tone="info">
        <p>
          Планировщик не подберёт блюдо, в составе которого есть выбранный аллерген. Если ограничений нет — ничего не
          отмечайте: сервер сохранит пустой список.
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
                <span className="block text-xs text-slate-500">
                  код {allergen.code} · реакция по умолчанию {allergen.severity}
                  {allergen.descriptionRu ? ` · ${allergen.descriptionRu}` : ''}
                </span>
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
        <CheckboxGroup
          options={data.restrictionRefs.map((item) => item.code)}
          values={restrictionCodes}
          onChange={setRestrictionCodes}
        />
        <div className="mt-1 space-y-1 text-xs text-slate-600">
          {data.restrictionRefs.map((item) => (
            <p key={item.code}>
              {item.nameRu} ({item.code}) {item.isHard ? '— жёсткое ограничение' : '— мягкое ограничение'}
            </p>
          ))}
        </div>
      </fieldset>

      <TextListField
        label="Личные исключения (название продукта)"
        hint="Например: «печень», «молочный шоколад». Контракт принимает от 2 до 120 символов."
        values={personalExclusions}
        onChange={setPersonalExclusions}
        placeholder="что не есть"
      />

      <Alert tone="warn" title="Сохранённые личные исключения API обратно не возвращает">
        <p>
          В GET /users/me нет поля personalExclusions, поэтому после сохранения списка он не показывается: при следующем
          открытии шага поле пустое. Отмечено в списке претензий к контракту.
        </p>
      </Alert>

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

/** Значение severity по контракту restrictionsSchema. */
type SeverityValue = (typeof SEVERITIES)[number];
