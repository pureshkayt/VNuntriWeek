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

/** Шаг 2 мастера: цели, кухни, сложность и лимиты готовки. */

/** Основные цели: выбирают ровно одну; от цели зависит целевая калорийность. */
const PRIMARY_GOALS = [
  { code: 'WEIGHT_LOSS', title: 'Похудение', hint: 'Целевая калорийность на 15% ниже вашего расхода (TDEE), но не ниже безопасного минимума. Меню и порции подберутся под этот режим.' },
  { code: 'MAINTENANCE', title: 'Поддержание веса', hint: 'Целевая калорийность равна расходу — энергия приходит и тратится в балансе.' },
  { code: 'WEIGHT_GAIN', title: 'Набор мышечной массы', hint: 'Целевая калорийность на 10% выше расхода, в пределах безопасного максимума.' },
] as const;

/** Дополнительные настройки: можно выбрать несколько или ничего. */
const EXTRA_GOALS = [
  { code: 'ACTIVE_FUEL', title: 'Больше белка', hint: 'Повышенная доля белка в БЖУ — поддержка мышц и сытость.' },
  { code: 'VARIETY', title: 'Разнообразие', hint: 'Меньше повторений одних и тех же блюд на неделе.' },
  { code: 'EASY_BUDGET_COOKING', title: 'Простое и экономное', hint: 'Приоритет простых и недорогих блюд.' },
] as const;
export function PreferencesStep({ data, saved, goBack }: StepProps) {
  const queryClient = useQueryClient();
  const savedPreferences = data.snapshot.preferences;

  const [primaryGoal, setPrimaryGoal] = useState<string>(() => {
    const saved = savedPreferences?.goals ?? [];
    return saved.find((code) => PRIMARY_GOALS.some((goal) => goal.code === code)) ?? 'MAINTENANCE';
  });
  const [extraGoals, setExtraGoals] = useState<string[]>(() => {
    const saved = savedPreferences?.goals ?? [];
    return saved.filter((code) => EXTRA_GOALS.some((goal) => goal.code === code));
  });
  const [cuisines, setCuisines] = useState<string[]>(
    savedPreferences?.cuisines?.length ? savedPreferences.cuisines : ['HOME', 'EVERYDAY'],
  );
  const [complexity, setComplexity] = useState<string[]>(
    savedPreferences?.complexityAllowance?.length ? savedPreferences.complexityAllowance : ['EASY', 'MEDIUM'],
  );
  const [dislikedCategories, setDislikedCategories] = useState<string[]>(savedPreferences?.dislikedCategories ?? []);
  const [spiceLevel, setSpiceLevel] = useState(String(savedPreferences?.spiceLevel ?? 1));
  const [varietyLevel, setVarietyLevel] = useState(String(savedPreferences?.varietyLevel ?? 4));
  const [perDay, setPerDay] = useState(String(savedPreferences?.maxCookMinutesPerDay ?? 120));
  const [repeatLimit, setRepeatLimit] = useState(String(savedPreferences?.maxRepeatSameRecipePerWeek ?? 2));
  const [favourites, setFavourites] = useState<string[]>(savedPreferences?.favouriteIngredientIds ?? []);
  const [disliked, setDisliked] = useState<string[]>(savedPreferences?.dislikedIngredientIds ?? []);

  const mutation = useMutation({
    mutationFn: () =>
      getApi().users.savePreferences({
        goals: knownOnly(ENUM_OPTIONS.goals, [primaryGoal, ...extraGoals]),
        cuisines: knownOnly(ENUM_OPTIONS.cuisines, cuisines),
        complexityAllowance: knownOnly(ENUM_OPTIONS.difficulties, complexity),
        dislikedCategories: knownOnly(ENUM_OPTIONS.dislikeCategories, dislikedCategories),
        favouriteIngredientIds: favourites,
        dislikedIngredientIds: disliked,
        spiceLevel: Number(spiceLevel),
        varietyLevel: Number(varietyLevel),
        // Лимит на одно блюдо убран из интерфейса (остался лимит на день): отправляем
        // сохранённое значение или дефолт 45 минут, чтобы схема предпочтений была довольна.
        maxCookMinutesPerMeal: savedPreferences?.maxCookMinutesPerMeal ?? 45,
        maxCookMinutesPerDay: Number(perDay),
        maxRepeatSameRecipePerWeek: Number(repeatLimit),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      saved('Цели и предпочтения сохранены.');
    },
  });


  return (
    <Card title="Цели и предпочтения" description="Цель и тонкости влияют на калорийность, подбор блюд и список покупок.">
      {mutation.error && <ApiErrorNotice error={mutation.error}/>}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Ваша цель</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {PRIMARY_GOALS.map((goal) => (
            <button
              key={goal.code}
              type="button"
              onClick={() => setPrimaryGoal(goal.code)}
              className={`rounded-xl border p-3 text-left transition ${
                primaryGoal === goal.code ? 'border-teal-700 bg-teal-50 ring-1 ring-teal-700' : 'border-slate-300 bg-white hover:border-teal-600'
              }`}
            >
              <span className="block text-sm font-semibold">{goal.title}</span>
              <span className="mt-1 block text-xs text-slate-600">{goal.hint}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <details className="fold"><summary>Вкусы и разнообразие</summary><div className="space-y-4"><fieldset>
        <legend className="mb-2 text-sm font-medium">Дополнительно (по желанию)</legend>
        <div className="space-y-2">
          {EXTRA_GOALS.map((goal) => (
            <label key={goal.code} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={extraGoals.includes(goal.code)}
                onChange={(event) =>
                  setExtraGoals((current) =>
                    event.target.checked ? [...current, goal.code] : current.filter((code) => code !== goal.code),
                  )
                }
              />
              <span>
                <span className="font-medium">{goal.title}</span>
                <span className="block text-xs text-slate-600">{goal.hint}</span>
              </span>
            </label>
          ))}
        </div>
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
        <p className="mt-2 text-xs text-slate-500">
          Сложность блюда — оценка трудовозатрат рецепта (время готовки и число шагов); она задана в библиотеке рецептов.
          Отметьте допустимые уровни — планировщик не будет предлагать блюда сложнее выбранного.
        </p>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <NumberField label="Острота (0–3)" value={spiceLevel} onChange={setSpiceLevel} min={0} max={3} />
        <NumberField
          label="Разнообразие (1–5)"
          value={varietyLevel}
          onChange={setVarietyLevel}
          min={1}
          max={5}
          hint="Чем выше значение, тем реже повторяются блюда за неделю; при «готовить одним блоком» повторы всё равно ограничены этим значением."
        />
        <NumberField
          label="Максимум минут готовки в день"
          value={perDay}
          onChange={setPerDay}
          min={15}
          max={600}
          hint="Если лимит слишком маленький, планировщик предложит только совсем простые блюда."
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
          labelGroup="dislikeCategory"
        />
      </fieldset>

      <IngredientPicker label="Любимые ингредиенты" hint="Начните вводить название продукта." ids={favourites} onChange={setFavourites} />
      <IngredientPicker
        label="Нелюбимые ингредиенты"
        hint="Эти продукты планировщик будет исключать из блюд."
        ids={disliked}
        onChange={setDisliked}
      />
      </div></details>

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
