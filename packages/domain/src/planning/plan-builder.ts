/**
 * Построение недельного рациона.
 *
 * Модель: последовательный детерминированный отбор по слотам приёмов пищи с
 * учётом разнообразия, повторности, лимитов времени и (если разрешено)
 * целевых макронутриентов. Это не «поиск оптимального рациона», а
 * предсказуемая эвристика с объяснениями каждого выбора — и это честно
 * зафиксировано в метаданных плана.
 */

import { MEAL_TYPES, PLAN_DEFAULTS, type MealType } from '@nutriweek/shared';
import { checksum } from '../internal/canonical.js';
import { MEAL_SLOTS_BY_CATEGORY } from '../recipes/filtering.js';
import { computeRecipeNutrition, type Lookups } from '../recipes/scaling.js';
import { mealLabelRu, scoreRecipe, sortScored } from '../recipes/scoring.js';
import type { DecisionRecord, NutritionTarget, PlanDraft, PlannedMealDraft, RecipeNutrition, RecipeView, UserContext } from '../types.js';

export interface PlanInput {
  user: UserContext;
  /** Рецепты, прошедшие жёсткие фильтры (allergen/restriction/time/…). */
  recipes: readonly RecipeView[];
  lookups: Lookups;
  /** null, если персональный расчёт запрещён правилами безопасности. */
  target: NutritionTarget | null;
  startDate: Date;
  daysCount?: number;
  /** Блюда, закреплённые пользователем вручную (не перестраиваются). */
  lockedMeals?: { dayIndex: number; mealType: MealType; recipeId: string; servings: number }[];
}

export interface PlanBuildResult extends PlanDraft {
  /** Диагностикой можно воспользоваться в интерфейсе и тестах. */
  rejectedCandidates: { slot: MealType; dayIndex: number; recipeId: string; reason: string }[];
  usedRecipesCount: number;
}

/**
 * Базовые доли суточной нормы по слотам (условная модель режима дня).
 * SNACK добавляет свою долю, поэтому фактические доли нормируются по
 * активным слотам — сумма всегда равна 1.
 */
const BASE_SLOT_SHARE: Record<MealType, number> = {
  BREAKFAST: 0.25,
  LUNCH: 0.4,
  DINNER: 0.35,
  SNACK: 0.15,
};

/** Верхняя граница рекомендации по порциям (валидация API: 1..12). */
const MAX_RECOMMENDED_SERVINGS = 12;

/** Диапазон «покрытие цели достигнут» для итоговой калорийности плана. */
const ENERGY_COVERAGE_BAND = { min: 0.85, max: 1.15 };

function energyShares(slots: MealType[]): Map<MealType, number> {
  const sum = slots.reduce((acc, slot) => acc + BASE_SLOT_SHARE[slot], 0);
  if (sum <= 0) return new Map();
  return new Map(slots.map((slot) => [slot, BASE_SLOT_SHARE[slot] / sum] as const));
}

function activeSlots(user: UserContext): MealType[] {
  const slots: MealType[] = [];
  if (user.useBreakfast) slots.push('BREAKFAST');
  if (user.useLunch) slots.push('LUNCH');
  if (user.useDinner) slots.push('DINNER');
  if (user.useSnacks && user.mealsPerDay >= 4) slots.push('SNACK');
  return slots;
}

function groupBySlot(recipes: readonly RecipeView[]): Map<MealType, RecipeView[]> {
  const map = new Map<MealType, RecipeView[]>();
  for (const slot of MEAL_TYPES) map.set(slot, []);
  for (const recipe of recipes) {
    for (const slot of MEAL_SLOTS_BY_CATEGORY[recipe.category]) {
      map.get(slot)?.push(recipe);
    }
  }
  for (const list of map.values()) {
    list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return map;
}

export function buildPlan(input: PlanInput): PlanBuildResult {
  const daysCount = input.daysCount ?? PLAN_DEFAULTS.daysCount;
  const user = input.user;
  const recipesById = new Map(input.recipes.map((recipe) => [recipe.id, recipe] as const));
  const bySlot = groupBySlot(input.recipes);
  const slots = activeSlots(user);
  const servings = Math.max(1, user.householdSize);
  const targetKcal = input.target?.allowed ? (input.target.kcalTarget ?? null) : null;
  /** Цель по калориям на домохозяйство в сутки (цель API задана на человека). */
  const householdDailyTarget = targetKcal !== null ? targetKcal * servings : null;
  const slotShare = energyShares(slots);
  /** Плановая и целевая энергия по слотам за весь план (для честной рекомендации). */
  const slotEnergy = new Map<MealType, { plannedKcal: number; targetKcal: number }>();
  for (const slot of slots) {
    slotEnergy.set(slot, {
      plannedKcal: 0,
      targetKcal: householdDailyTarget !== null ? householdDailyTarget * daysCount * (slotShare.get(slot) ?? 0) : 0,
    });
  }

  const meals: PlannedMealDraft[] = [];
  const decisionLog: DecisionRecord[] = [];
  const warnings: string[] = [];
  const rejectedCandidates: PlanBuildResult['rejectedCandidates'] = [];
  const recipeCounts = new Map<string, number>();
  const mainIngredientCounts = new Map<string, number>();
  const minutesPerDay: { dayIndex: number; minutes: number }[] = [];
  const nutritionTotals: { kcal: number; proteinG: number; fatG: number; carbsG: number } = {
    kcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
  };
  let exactNutrition = true;
  let unknownWeighted = 0;
  let knownWeight = 0;

  if (slots.length === 0) {
    warnings.push('Все приёмы пищи отключены в настройках — рацион пуст.');
  }

  const locked = new Map<string, { recipeId: string; servings: number }>();
  for (const item of input.lockedMeals ?? []) {
    locked.set(`${item.dayIndex}:${item.mealType}`, { recipeId: item.recipeId, servings: item.servings });
  }

  for (let dayIndex = 0; dayIndex < daysCount; dayIndex++) {
    let remainingMinutes = user.maxCookMinutesPerDay;
    let dayMinutes = 0;

    for (const slot of slots) {
      const lockKey = `${dayIndex}:${slot}`;
      const lockedEntry = locked.get(lockKey);

      let chosen: RecipeView | null = null;
      let nutrition: RecipeNutrition | null = null;
      let why: string | null = null;

      if (lockedEntry) {
        const lockedRecipe = recipesById.get(lockedEntry.recipeId);
        if (lockedRecipe) {
          chosen = lockedRecipe;
          nutrition = computeRecipeNutrition({ recipe: lockedRecipe, servings: lockedEntry.servings, lookups: input.lookups });
          why = 'закреплено вручную';
          meals.push({ dayIndex, mealType: slot, recipeId: lockedRecipe.id, servings: lockedEntry.servings, manual: true });
        }
      }

      if (!chosen) {
        const pool = bySlot.get(slot) ?? [];
        if (pool.length === 0) {
          warnings.push(`Нет подходящих рецептов для слота «${mealLabelRu(slot)}».`);
          continue;
        }

        const maxRepeat = Math.max(1, user.maxRepeatSameRecipePerWeek);
        const scored = sortScored(
          pool.map((recipe) => {
            const recipeNutrition = computeRecipeNutrition({ recipe, servings, lookups: input.lookups });
            return scoreRecipe(recipe, { user, ingredientsById: input.lookups.ingredientsById, target: input.target, recipeCounts, mainIngredientCounts }, { nutrition: recipeNutrition.perServing });
          }),
        );

        const withinRepeatLimit = scored.filter((item) => (recipeCounts.get(item.recipe.id) ?? 0) < maxRepeat);
        let candidates = withinRepeatLimit;
        if (candidates.length === 0) {
          candidates = scored;
          warnings.push(
            `Рецептов для слота «${mealLabelRu(slot)}» меньше, чем нужно на неделю: разрешено повторение (${maxRepeat} раз максимум превышено).`,
          );
        }

        const minutesFits = candidates.filter((item) => {
          const minutes = item.recipe.cookMinutes + item.recipe.prepMinutes;
          return minutes <= remainingMinutes;
        });

        let selected = minutesFits[0];
        if (!selected) {
          selected = [...candidates].sort((a, b) => {
            const am = a.recipe.cookMinutes + a.recipe.prepMinutes;
            const bm = b.recipe.cookMinutes + b.recipe.prepMinutes;
            if (am !== bm) return am - bm;
            return a.recipe.id < b.recipe.id ? -1 : 1;
          })[0];
          warnings.push(
            `День ${dayIndex + 1}: ни одно блюдо не влезает в остаток времени (${remainingMinutes} мин); выбрано самое быстрое.`,
          );
          for (const item of candidates.slice(0, 5)) {
            rejectedCandidates.push({
              slot,
              dayIndex,
              recipeId: item.recipe.id,
              reason: `не помещается в оставшееся время дня: ${item.recipe.cookMinutes + item.recipe.prepMinutes} мин > ${remainingMinutes} мин`,
            });
          }
        } else {
          for (const item of candidates.slice(0, 3)) {
            if (item.recipe.id === selected.recipe.id) continue;
            rejectedCandidates.push({
              slot,
              dayIndex,
              recipeId: item.recipe.id,
              reason: `оценка ${item.score} ниже выбранной ${selected.score}`,
            });
          }
        }

        if (!selected) {
          warnings.push(`Нет подходящего блюда для слота «${mealLabelRu(slot)}» — слот пропущен.`);
          continue;
        }

        chosen = selected.recipe;
        nutrition = computeRecipeNutrition({ recipe: chosen, servings, lookups: input.lookups });
        why = `оценка ${selected.score} (предпочтения ${selected.parts.preferenceMatch}, разнообразие ${selected.parts.variety}, соответствие БЖУ ${selected.parts.nutritionFit}, время ${selected.parts.cookTimeFit})`;
        meals.push({ dayIndex, mealType: slot, recipeId: chosen.id, servings, manual: false });
      }

      const minutes = chosen.cookMinutes + chosen.prepMinutes;
      remainingMinutes -= minutes;
      dayMinutes += minutes;
      recipeCounts.set(chosen.id, (recipeCounts.get(chosen.id) ?? 0) + 1);
      for (const ri of chosen.ingredients) {
        if (!ri.isMain) continue;
        mainIngredientCounts.set(ri.ingredientId, (mainIngredientCounts.get(ri.ingredientId) ?? 0) + 1);
      }

      if (nutrition) {
        decisionLog.push({
          subjectType: 'meal',
          subjectId: `${dayIndex}:${slot}:${chosen.id}`,
          code: 'PREFERENCE_MATCH',
          messageRu: `${mealLabelRu(slot)}, день ${dayIndex + 1}: ${chosen.titleRu} — ${why}`,
          meta: {
            score: nutrition.exact ? 1 : 0,
            minutes,
            servings: meals[meals.length - 1]?.servings ?? servings,
            approximateNutrition: !nutrition.exact,
            unknownNutritionShare: nutrition.unknownShare,
          },
        });

        if (input.target?.allowed) {
          nutritionTotals.kcal += nutrition.total.kcal;
          nutritionTotals.proteinG += nutrition.total.proteinG;
          nutritionTotals.fatG += nutrition.total.fatG;
          nutritionTotals.carbsG += nutrition.total.carbsG;
          exactNutrition = exactNutrition && nutrition.exact;
          unknownWeighted += nutrition.unknownShare * nutrition.total.kcal;
          knownWeight += Math.max(1, nutrition.total.kcal);
          const slotAgg = slotEnergy.get(slot);
          if (slotAgg) slotAgg.plannedKcal += nutrition.total.kcal;
        }
      }
    }

    minutesPerDay.push({ dayIndex, minutes: dayMinutes });

    if (input.target?.allowed && dayMinutes > user.maxCookMinutesPerDay) {
      warnings.push(`День ${dayIndex + 1}: суммарное время готовки ${dayMinutes} мин превышает лимит ${user.maxCookMinutesPerDay} мин.`);
    }
  }

  const perDayDivisor = Math.max(1, daysCount);
  const plannedDailyKcal = meals.length > 0 ? nutritionTotals.kcal / perDayDivisor : 0;

  const nutrition: RecipeNutrition | null = input.target?.allowed
    ? {
        // Семантика aggregate-значения: servings = дни плана, поэтому perServing
        // = средние показатели на один день рациона на всё домохозяйство.
        perServing: {
          kcal: meals.length > 0 ? Math.round(nutritionTotals.kcal / perDayDivisor) : 0,
          proteinG: meals.length > 0 ? Math.round(nutritionTotals.proteinG / perDayDivisor) : 0,
          fatG: meals.length > 0 ? Math.round(nutritionTotals.fatG / perDayDivisor) : 0,
          carbsG: meals.length > 0 ? Math.round(nutritionTotals.carbsG / perDayDivisor) : 0,
        },
        total: nutritionTotals,
        servings: daysCount,
        exact: exactNutrition,
        unknownShare: knownWeight > 0 ? Math.round((unknownWeighted / knownWeight) * 1000) / 1000 : 0,
      }
    : null;

  const energyCoverage =
    householdDailyTarget !== null && householdDailyTarget > 0
      ? Math.round((plannedDailyKcal / householdDailyTarget) * 100) / 100
      : null;

  const perPersonPerDay =
    input.target?.allowed && meals.length > 0 && servings > 0
      ? {
          kcal: Math.round(nutritionTotals.kcal / (perDayDivisor * servings)),
          proteinG: Math.round(nutritionTotals.proteinG / (perDayDivisor * servings)),
          fatG: Math.round(nutritionTotals.fatG / (perDayDivisor * servings)),
          carbsG: Math.round(nutritionTotals.carbsG / (perDayDivisor * servings)),
        }
      : null;

  if (
    energyCoverage !== null &&
    meals.length > 0 &&
    (energyCoverage < ENERGY_COVERAGE_BAND.min || energyCoverage > ENERGY_COVERAGE_BAND.max)
  ) {
    const text =
      `План покрывает ${Math.round(energyCoverage * 100)}% целевой калорийности: ` +
      `${Math.round(plannedDailyKcal)} ккал в сутки на домохозяйство из ${servings} человек ` +
      `при расчётной цели ${Math.round(householdDailyTarget ?? 0)} ккал. Порции автоматически не менялись: ` +
      `увеличьте порции в редакторе плана или добавьте перекус.`;
    warnings.push(text);
    decisionLog.push({
      subjectType: 'plan',
      subjectId: 'energy-coverage',
      code: 'ENERGY_COVERAGE',
      messageRu: text,
      meta: {
        energyCoverage,
        plannedDailyKcal: Math.round(plannedDailyKcal),
        targetDailyKcal: Math.round(householdDailyTarget ?? 0),
        householdSize: servings,
      },
    });
  }

  for (const [slot, agg] of slotEnergy) {
    if (agg.targetKcal <= 0 || agg.plannedKcal >= 0.8 * agg.targetKcal) continue;
    const coveragePct = Math.round((agg.plannedKcal / agg.targetKcal) * 100);
    const suggestedServings = Math.min(
      MAX_RECOMMENDED_SERVINGS,
      Math.max(servings, Math.round((servings * agg.targetKcal) / Math.max(1, agg.plannedKcal))),
    );
    warnings.push(
      `${mealLabelRu(slot)}: ${Math.round(agg.plannedKcal / perDayDivisor)} ккал в сутки на домохозяйство ` +
        `вместо ${Math.round(agg.targetKcal / perDayDivisor)} ккал (${coveragePct}% цели) — ` +
        `увеличьте порции до ${suggestedServings} или выберите более сытное блюдо.`,
    );
  }

  if (!input.target?.allowed && meals.length > 0) {
    warnings.push(
      'Числовые ориентиры по калориям и БЖУ не рассчитаны: персональный расчёт ограничен правилами безопасности.',
    );
  }

  const inputChecksum = checksum({
    userId: user.userId,
    daysCount,
    startDate: input.startDate,
    slots,
    servings,
    householdSize: user.householdSize,
    recipes: input.recipes.map((recipe) => ({ id: recipe.id, version: recipe.slug })),
    locked: input.lockedMeals ?? [],
    user: {
      allergens: user.allergens.map((a) => a.code),
      restrictions: user.restrictionCodes,
      disliked: user.dislikedIngredientIds,
      dislikedCategories: user.dislikedCategories,
      personalExclusions: user.personalExclusions,
      excludedRecipes: user.excludedRecipeIds,
      goals: user.goals,
      cuisines: user.cuisines,
      varietyLevel: user.varietyLevel,
      maxCookMinutesPerMeal: user.maxCookMinutesPerMeal,
      maxCookMinutesPerDay: user.maxCookMinutesPerDay,
      complexityAllowance: user.complexityAllowance,
      maxRepeatSameRecipePerWeek: user.maxRepeatSameRecipePerWeek,
      equipmentCodes: user.equipmentCodes,
      pantry: user.pantry.map((p) => ({ ingredientId: p.ingredientId, quantityGrams: p.quantityGrams })),
      profile: user.profile,
    },
    targetAllowed: input.target?.allowed ?? false,
    kcalTarget: input.target?.kcalTarget ?? null,
  });

  return {
    daysCount,
    householdSize: user.householdSize,
    startDate: input.startDate,
    meals,
    nutrition,
    energyCoverage,
    perPersonPerDay,
    totalCookMinutesPerDay: minutesPerDay,
    decisionLog,
    warnings,
    inputChecksum,
    rejectedCandidates,
    usedRecipesCount: recipeCounts.size,
  };
}

/** Калорийность плана в среднем на день (для карточки «итог недели»). */
export function planDailyAverageKcal(plan: PlanDraft): number | null {
  if (!plan.nutrition || plan.daysCount <= 0) return null;
  return Math.round(plan.nutrition.total.kcal / plan.daysCount);
}

/** Проверка, что замена блюда не нарушает дневной бюджет времени. */
export function mealMinutes(recipe: RecipeView): number {
  return recipe.cookMinutes + recipe.prepMinutes;
}

