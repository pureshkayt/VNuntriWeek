/**
 * Масштабирование рецепта и расчёт его питательной ценности.
 *
 * Важно для честности расчёта: ценность считается только по ингредиентам с
 * подтверждёнными данными. Доля массы ингредиентов без данных возвращается
 * отдельным полем `unknownShare`, чтобы интерфейс мог показать «значения
 * приблизительные», а не выдавать цифру как точную.
 */

import type { IngredientView, RecipeNutrition, RecipeView, UnitView } from '../types.js';
import { ceilToInt, quantityToGrams, roundToInt, scaleQuantity } from '../units/conversion.js';

export interface Lookups {
  unitsById: ReadonlyMap<string, UnitView>;
  ingredientsById: ReadonlyMap<string, IngredientView>;
}

export interface GramDemandLine {
  recipeIngredientId: string;
  ingredientId: string;
  ingredientNameRu: string;
  /** Точное значение до округления. */
  gramsExact: number;
  /** Округление вверх: неполный грамм берётся с запасом. */
  grams: number;
  isMain: boolean;
  isOptional: boolean;
  approximateUnit: boolean;
  /** Ингредиент или единица не позволяют точно посчитать массу. */
  massUnknown: boolean;
}

export interface ScaledRecipe {
  recipeId: string;
  servings: number;
  lines: GramDemandLine[];
  totalGrams: number;
  /** Масса, которую нельзя перевести в граммы (например «щепотка», «пучок»). */
  unconvertibleGrams: number;
}

/**
 * Спрос в граммах на одно блюдо (рецепт × порции households).
 * Количество в рецепте хранится на servingsDefault порций.
 */
export function scaleRecipeToGrams(recipe: RecipeView, servings: number, lookups: Lookups): ScaledRecipe {
  const lines: GramDemandLine[] = [];
  let totalGrams = 0;
  let unconvertibleGrams = 0;

  for (const ri of recipe.ingredients) {
    const quantity = scaleQuantity(ri.quantity, recipe.servingsDefault, servings);
    const unit = lookups.unitsById.get(ri.unitId);
    const ingredient = lookups.ingredientsById.get(ri.ingredientId);
    const converted = quantityToGrams(quantity, unit, ingredient?.unitMassGrams);

    if (!converted || !ingredient) {
      unconvertibleGrams += quantity;
      lines.push({
        recipeIngredientId: ri.id,
        ingredientId: ri.ingredientId,
        ingredientNameRu: ingredient?.nameRu ?? 'неизвестный ингредиент',
        gramsExact: quantity,
        grams: 0,
        isMain: ri.isMain,
        isOptional: ri.isOptional,
        approximateUnit: true,
        massUnknown: true,
      });
      continue;
    }

    const grams = ceilToInt(converted.grams);
    totalGrams += grams;
    lines.push({
      recipeIngredientId: ri.id,
      ingredientId: ri.ingredientId,
      ingredientNameRu: ingredient.nameRu,
      gramsExact: converted.grams,
      grams,
      isMain: ri.isMain,
      isOptional: ri.isOptional,
      approximateUnit: converted.approximate,
      massUnknown: false,
    });
  }

  return { recipeId: recipe.id, servings, lines, totalGrams, unconvertibleGrams };
}

export interface RecipeNutritionInput {
  recipe: RecipeView;
  servings: number;
  lookups: Lookups;
  /** Явно известная ценность рецепта (например, подтверждённая источником) имеет приоритет. */
  declaredNutritionPer100?: {
    perBase: number;
    kcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
  } | null;
}

/**
 * Питательная ценность блюда на указанное число порций.
 * Считается по граммам каждого ингредиента: kcal = grams × kcal/100.
 */
export function computeRecipeNutrition(input: RecipeNutritionInput): RecipeNutrition {
  const { recipe, servings, lookups } = input;
  const scaled = scaleRecipeToGrams(recipe, servings, lookups);

  // Явно подтверждённая ценность рецепта имеет приоритет: она пересчитывается
  // от рассчитанной массы блюда (perBase — база указания, обычно 100 г).
  const declared = input.declaredNutritionPer100 ?? null;
  if (declared && scaled.totalGrams > 0) {
    const perBase = declared.perBase > 0 ? declared.perBase : 100;
    const factor = scaled.totalGrams / perBase;
    const total = {
      kcal: roundToInt(declared.kcal * factor),
      proteinG: roundToInt(declared.proteinG * factor),
      fatG: roundToInt(declared.fatG * factor),
      carbsG: roundToInt(declared.carbsG * factor),
    };
    const perServing = {
      kcal: servings > 0 ? roundToInt((declared.kcal * factor) / servings) : 0,
      proteinG: servings > 0 ? roundToInt((declared.proteinG * factor) / servings) : 0,
      fatG: servings > 0 ? roundToInt((declared.fatG * factor) / servings) : 0,
      carbsG: servings > 0 ? roundToInt((declared.carbsG * factor) / servings) : 0,
    };
    return { perServing, total, servings, exact: true, unknownShare: 0 };
  }

  let kcal = 0;
  let proteinG = 0;
  let fatG = 0;
  let carbsG = 0;
  let knownMass = 0;
  let unknownMass = 0;
  let allExact = true;

  for (const line of scaled.lines) {
    if (line.massUnknown) {
      allExact = false;
      continue;
    }
    const ingredient = lookups.ingredientsById.get(line.ingredientId);
    const nutrition = ingredient?.nutrition ?? null;
    const perBase = nutrition?.perBase ?? 100;

    if (!ingredient || !ingredient.nutritionKnown || !nutrition) {
      allExact = false;
      unknownMass += line.grams;
      continue;
    }

    const factor = line.grams / perBase;
    if (nutrition.confidence !== 'EXACT' || line.approximateUnit) allExact = false;
    kcal += nutrition.kcal * factor;
    proteinG += nutrition.proteinG * factor;
    fatG += nutrition.fatG * factor;
    carbsG += nutrition.carbsG * factor;
    knownMass += line.grams;
  }

  const totalMass = knownMass + unknownMass;
  const unknownShare = totalMass > 0 ? unknownMass / totalMass : 0;

  const total = {
    kcal: roundToInt(kcal),
    proteinG: roundToInt(proteinG),
    fatG: roundToInt(fatG),
    carbsG: roundToInt(carbsG),
  };
  const perServing = {
    kcal: servings > 0 ? roundToInt(kcal / servings) : 0,
    proteinG: servings > 0 ? roundToInt(proteinG / servings) : 0,
    fatG: servings > 0 ? roundToInt(fatG / servings) : 0,
    carbsG: servings > 0 ? roundToInt(carbsG / servings) : 0,
  };

  return {
    perServing,
    total,
    servings,
    exact: allExact && recipe.nutritionKnown !== false && unknownShare === 0,
    unknownShare: Math.round(unknownShare * 1000) / 1000,
  };
}

/** Калорийность блюда на порцию — используется для дневных ориентиров. */
export function servingKcal(nutrition: RecipeNutrition): number {
  return nutrition.servings > 0 ? Math.round(nutrition.total.kcal / nutrition.servings) : 0;
}

