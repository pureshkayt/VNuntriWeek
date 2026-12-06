'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { CheckboxGroup, NumberField } from '../../components/forms';
import { IngredientPicker } from '../../components/ingredient-picker';
import { ApiErrorNotice, Button, Card } from '../../components/ui';
import { getApi } from '../../lib/client-api';
import { ENUM_OPTIONS, knownOnly, optionsFor } from '../../lib/enums';
import { queryKeys } from '../../lib/query-keys';
import type { StepProps } from './types';

/** Шаг 2 мастера: цели, кухни, сложность и лимиты готовки — PUT /users/me/preferences. */
export function PreferencesStep({ data, saved, goBack }: StepProps) {
  const queryClient = useQueryClient();
  const savedPreferences = data.snapshot.preferences;

  const [goals, setGoals] = useState<string[]>(savedPreferences?.goals?.length ? savedPreferences.goals : ['BALANCED']);
  const [cuisines, setCuisines] = useState<string[]>(
    savedPreferences?.cuisines?.length ? savedPreferences.cuisines : ['HOME', 'EVERYDAY'],
  );
  const [complexity, setComplexity] = useState<string[]>(
    savedPreferences?.complexityAllowance?.length ? savedPreferences.complexityAllowance : ['EASY', 'MEDIUM'],
  );
  const [dislikedCategories, setDislikedCategories] = useState<string[]>(savedPreferences?.dislikedCategories ?? []);
  const [spiceLevel, setSpiceLevel] = useState(String(savedPreferences?.spiceLevel ?? 1));
  const [varietyLevel, setVarietyLevel] = useState(String(savedPreferences?.varietyLevel ?? 4));
  const [perMeal, setPerMeal] = useState(String(savedPreferences?.maxCookMinutesPerMeal ?? 45));
  const [perDay, setPerDay] = useState(String(savedPreferences?.maxCookMinutesPerDay ?? 120));
  const [repeatLimit, setRepeatLimit] = useState(String(savedPreferences?.maxRepeatSameRecipePerWeek ?? 2));
  const [favourites, setFavourites] = useState<string[]>(savedPreferences?.favouriteIngredientIds ?? []);
  const [disliked, setDisliked] = useState<string[]>(savedPreferences?.dislikedIngredientIds ?? []);

  const mutation = useMutation({
    mutationFn: () =>
      getApi().users.savePreferences({
        goals: knownOnly(ENUM_OPTIONS.goals, goals),
        cuisines: knownOnly(ENUM_OPTIONS.cuisines, cuisines),
        complexityAllowance: knownOnly(ENUM_OPTIONS.difficulties, complexity),
        dislikedCategories: knownOnly(ENUM_OPTIONS.dislikeCategories, dislikedCategories),
        favouriteIngredientIds: favourites,
        dislikedIngredientIds: disliked,
        spiceLevel: Number(spiceLevel),
        varietyLevel: Number(varietyLevel),
        maxCookMinutesPerMeal: Number(perMeal),
        maxCookMinutesPerDay: Number(perDay),
        maxRepeatSameRecipePerWeek: Number(repeatLimit),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      saved('Цели и предпочтения сохранены.');
    },
  });

  if (mutation.error) return <ApiErrorNotice error={mutation.error} />;

  return (
    <Card title="Цели и предпочтения" description="Сервер сохранит их через PUT /users/me/preferences.">
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Цель питания</legend>
        <CheckboxGroup options={optionsFor('goals', data.enums.goals)} values={goals} onChange={setGoals} labelGroup="goal" />
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Кухни</legend>
        <CheckboxGroup
          options={optionsFor('cuisines', data.enums.cuisines)}
          values={cuisines}
          onChange={setCuisines}
          labelGroup="cuisine"
        />
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Сложность блюд, которую вы допускаете</legend>
        <CheckboxGroup
          options={optionsFor('difficulties', data.enums.difficulties)}
          values={complexity}
          onChange={setComplexity}
          labelGroup="difficulty"
        />
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField label="Острота (0–3)" value={spiceLevel} onChange={setSpiceLevel} min={0} max={3} />
        <NumberField label="Разнообразие (1–5)" value={varietyLevel} onChange={setVarietyLevel} min={1} max={5} />
        <NumberField
          label="Максимум минут на одно блюдо"
          value={perMeal}
          onChange={setPerMeal}
          min={5}
          max={240}
          hint="Контракт допускает 5–240 минут."
        />
        <NumberField
          label="Максимум минут готовки в день"
          value={perDay}
          onChange={setPerDay}
          min={15}
          max={600}
          hint="Подсказка по сид-данным: при 45 минутах в день планировщик отклоняет все 33 рецепта каталога — нужно 120 и больше."
        />
        <NumberField
          label="Сколько раз в неделю можно повторять блюдо"
          value={repeatLimit}
          onChange={setRepeatLimit}
          min={1}
          max={7}
        />
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">Нелюбимые категории продуктов</legend>
        <CheckboxGroup
          options={optionsFor('dislikeCategories', data.enums.dislikeCategories)}
          values={dislikedCategories}
          onChange={setDislikedCategories}
        />
      </fieldset>

      <IngredientPicker label="Любимые ингредиенты" hint="Поиск по справочнику ингредиентов API." ids={favourites} onChange={setFavourites} />
      <IngredientPicker
        label="Нелюбимые ингредиенты"
        hint="Эти продукты планировщик будет исключать из блюд."
        ids={disliked}
        onChange={setDisliked}
      />

      <div className="flex gap-2">
        <Button type="button" tone="secondary" onClick={goBack}>
          Назад
        </Button>
        <Button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending || goals.length === 0}>
          {mutation.isPending ? 'Сохраняем...' : 'Сохранить и дальше'}
        </Button>
      </div>
    </Card>
  );
}
