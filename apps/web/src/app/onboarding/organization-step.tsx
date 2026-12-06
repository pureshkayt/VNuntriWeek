'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { NumberField, SwitchField } from '../../components/forms';
import { ApiErrorNotice, Button, Card } from '../../components/ui';
import { getApi } from '../../lib/client-api';
import { queryKeys } from '../../lib/query-keys';
import type { StepProps } from './types';

/** Шаг 4 мастера: размер домохозяйства, приёмы пищи и оборудование — PUT /users/me/organization. */
export function OrganizationStep({ data, saved, goBack }: StepProps) {
  const queryClient = useQueryClient();
  const preferences = data.snapshot.preferences;

  const [householdSize, setHouseholdSize] = useState(String(preferences?.householdSize ?? data.enums.defaults.householdSize));
  const [mealsPerDay, setMealsPerDay] = useState(String(preferences?.mealsPerDay ?? data.enums.defaults.mealsPerDay));
  const [useBreakfast, setUseBreakfast] = useState(preferences?.useBreakfast ?? true);
  const [useLunch, setUseLunch] = useState(preferences?.useLunch ?? true);
  const [useDinner, setUseDinner] = useState(preferences?.useDinner ?? true);
  const [useSnacks, setUseSnacks] = useState(preferences?.useSnacks ?? true);
  const [batchCooking, setBatchCooking] = useState(preferences?.batchCooking ?? false);
  const [equipmentCodes, setEquipmentCodes] = useState<string[]>(preferences?.equipmentCodes ?? []);

  const mutation = useMutation({
    mutationFn: () =>
      getApi().users.saveOrganization({
        householdSize: Number(householdSize),
        mealsPerDay: Number(mealsPerDay),
        useBreakfast,
        useLunch,
        useDinner,
        useSnacks,
        batchCooking,
        equipmentCodes,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      saved('Организация питания сохранена.');
    },
  });

  if (mutation.error) return <ApiErrorNotice error={mutation.error} />;

  return (
    <Card title="Домохозяйство и кухня" description="Эти же значения планировщик использует по умолчанию.">
      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField
          label="Сколько человек ест по этому плану"
          value={householdSize}
          onChange={setHouseholdSize}
          min={1}
          max={12}
          hint="От 1 до 12 человек."
        />
        <NumberField
          label="Сколько приёмов пищи в день"
          value={mealsPerDay}
          onChange={setMealsPerDay}
          min={2}
          max={6}
          hint="От 2 до 6 приёмов."
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Какие приёмы пищи планировать</legend>
        <SwitchField label="Завтрак" checked={useBreakfast} onChange={setUseBreakfast} />
        <SwitchField label="Обед" checked={useLunch} onChange={setUseLunch} />
        <SwitchField label="Ужин" checked={useDinner} onChange={setUseDinner} />
        <SwitchField label="Перекусы" checked={useSnacks} onChange={setUseSnacks} />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">Формат готовки</legend>
        <SwitchField
          label="Готовить одним блоком"
          checked={batchCooking}
          onChange={setBatchCooking}
          hint="Одно блюдо на несколько приёмов одного дня: планировщик может повторять блюдо внутри дня, чтобы вам не стоять у плиты четыре раза в день."
        />
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Оборудование на кухне</legend>
        <p className="mb-1 text-xs text-slate-500">
          Отметьте технику, которая у вас есть: блюда, требующие её, планировщик сможет предлагать; без отметки — не будет.
        </p>
        <div className="grid gap-1 sm:grid-cols-3">
          {data.equipment.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={equipmentCodes.includes(item.code)}
                onChange={() =>
                  setEquipmentCodes((current) =>
                    current.includes(item.code) ? current.filter((code) => code !== item.code) : [...current, item.code],
                  )
                }
              />
              <span>{item.nameRu}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex gap-2">
        <Button type="button" tone="secondary" onClick={goBack}>
          Назад
        </Button>
        <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          {mutation.isPending ? 'Сохраняем...' : 'Сохранить и дальше'}
        </Button>
      </div>
    </Card>
  );
}
