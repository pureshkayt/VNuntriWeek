/**
 * Мягкое ранжирование рецептов для планировщика.
 *
 * Все вклады нормированы в [0, 1] и складываются с весами из
 * OPTIMIZER_DEFAULTS.weights. Ни один вклад не использует случайность:
 * при одинаковых вкладях выбор определяется идентификатором рецепта,
 * поэтому генерация рациона воспроизводима (важно для тестов и повторных
 * запросов с тем же входом).
 */

import { OPTIMIZER_DEFAULTS } from '@nutriweek/shared';
import type { MealType, NutritionTarget, RecipeView, UserContext, IngredientView } from '../types.js';

export interface RecipeScoreParts {
  preferenceMatch: number;
  variety: number;
  nutritionFit: number;
  cookTimeFit: number;
  repetitionPenalty: number;
  mainIngredientPenalty: number;
}

export interface ScoredRecipe {
  recipe: RecipeView;
  score: number;
  parts: RecipeScoreParts;
}

export interface RecipeScoreContext {
  user: UserContext;
  ingredientsById: ReadonlyMap<string, IngredientView>;
  target: NutritionTarget | null;
  /** Сколько раз рецепт уже поставлен в текущем плане. */
  recipeCounts: ReadonlyMap<string, number>;
  /** Сколько раз уже использован главный ингредиент рецепта. */
  mainIngredientCounts: ReadonlyMap<string, number>;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Насколько макронутриентный профиль блюда близок к целевому распределению. */
export function nutritionFitScore(recipeNutrition: { kcal: number; proteinG: number; fatG: number; carbsG: number }, target: NutritionTarget | null): number {
  if (!target || !target.macros || recipeNutrition.kcal <= 0) return 0.5;

  const kcalFromMacros =
    recipeNutrition.proteinG * 4 + recipeNutrition.fatG * 9 + recipeNutrition.carbsG * 4;
  if (kcalFromMacros <= 0) return 0.5;

  const proteinPct = (recipeNutrition.proteinG * 4) / kcalFromMacros;
  const fatPct = (recipeNutrition.fatG * 9) / kcalFromMacros;
  const carbsPct = (recipeNutrition.carbsG * 4) / kcalFromMacros;

  const distance =
    Math.abs(proteinPct - target.macros.proteinPct / 100) +
    Math.abs(fatPct - target.macros.fatPct / 100) +
    Math.abs(carbsPct - target.macros.carbsPct / 100);

  // distance ∈ [0, 2]: 0 — идеальное совпадение, 2 — полная противоположность.
  return clamp01(1 - distance / 2);
}

export function scoreRecipe(
  recipe: RecipeView,
  ctx: RecipeScoreContext,
  meal: { nutrition: { kcal: number; proteinG: number; fatG: number; carbsG: number } },
): ScoredRecipe {
  const { user } = ctx;
  const weights = OPTIMIZER_DEFAULTS.weights;

  const totalIngredients = recipe.ingredients.length || 1;
  const favouriteHits = recipe.ingredients.filter((ri) => user.favouriteIngredientIds.includes(ri.ingredientId)).length;
  const favouriteRatio = favouriteHits / totalIngredients;

  const cuisines = new Set(user.cuisines);
  const cuisineMatch = cuisines.size === 0 ? 0.5 : cuisines.has(recipe.cuisine) ? 1 : 0.25;
  const favouriteRecipeBonus = user.favouriteRecipeIds.includes(recipe.id) ? 1 : 0;

  const preferenceMatch = clamp01(0.4 * favouriteRatio + 0.3 * cuisineMatch + 0.3 * favouriteRecipeBonus);

  const maxRepeat = Math.max(1, user.maxRepeatSameRecipePerWeek);
  const usedTimes = ctx.recipeCounts.get(recipe.id) ?? 0;
  const repetitionPenalty = clamp01(usedTimes / maxRepeat);

  const mainIngredients = recipe.ingredients.filter((ri) => ri.isMain).map((ri) => ri.ingredientId);
  const mainHits = mainIngredients.filter((id) => (ctx.mainIngredientCounts.get(id) ?? 0) > 0).length;
  const mainIngredientPenalty = mainIngredients.length > 0 ? clamp01(mainHits / mainIngredients.length) : 0;

  // varietyLevel 1..5: при 1 разнообразие почти не важно, при 5 — критично.
  const varietyImportance = clamp01((user.varietyLevel - 1) / 4);
  // batchCooking смягчает штраф за повтор, но чем выше желаемое разнообразие
  // (varietyLevel 4–5), тем реже одно блюдо должно повторяться: смягчение слабее.
  const batchCookingDiscount = user.batchCooking ? (user.varietyLevel >= 4 ? 0.7 : 0.4) : 1;
  const variety = clamp01((1 - repetitionPenalty) * 0.6 + (1 - mainIngredientPenalty) * 0.4) * varietyImportance;

  const totalMinutes = recipe.cookMinutes + recipe.prepMinutes;
  const cookTimeFit = clamp01(1 - totalMinutes / Math.max(1, user.maxCookMinutesPerMeal));

  const nutritionFit = nutritionFitScore(meal.nutrition, ctx.target);

  const score =
    weights.preferenceMatch * preferenceMatch +
    weights.variety * variety +
    weights.nutritionFit * nutritionFit +
    weights.cookTime * cookTimeFit -
    weights.repetition * repetitionPenalty * batchCookingDiscount -
    // Штраф за повтор главного продукта: отдельный, потому что он сильнее всего
    // влияет на ощущение «одинаковой недели».
    weights.variety * mainIngredientPenalty * 0.5;

  return {
    recipe,
    score: Math.round(score * 10000) / 10000,
    parts: {
      preferenceMatch: Math.round(preferenceMatch * 1000) / 1000,
      variety: Math.round(variety * 1000) / 1000,
      nutritionFit: Math.round(nutritionFit * 1000) / 1000,
      cookTimeFit: Math.round(cookTimeFit * 1000) / 1000,
      repetitionPenalty: Math.round(repetitionPenalty * 1000) / 1000,
      mainIngredientPenalty: Math.round(mainIngredientPenalty * 1000) / 1000,
    },
  };
}

/** Стабильный порядок: по убыванию оценки, затем по id. */
export function sortScored(items: readonly ScoredRecipe[]): ScoredRecipe[] {
  return [...items].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.recipe.id < b.recipe.id ? -1 : a.recipe.id > b.recipe.id ? 1 : 0;
  });
}

export function mealLabelRu(mealType: MealType): string {
  switch (mealType) {
    case 'BREAKFAST':
      return 'завтрак';
    case 'LUNCH':
      return 'обед';
    case 'DINNER':
      return 'ужин';
    case 'SNACK':
      return 'перекус';
    default:
      return mealType;
  }
}
