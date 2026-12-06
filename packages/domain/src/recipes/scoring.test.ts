import { describe, expect, it } from 'vitest';

import { ingredientView, mapById, nutritionTarget, recipeIngredient, recipeView, userContext } from '../testing/fixtures.js';
import { mealLabelRu, nutritionFitScore, scoreRecipe, sortScored, type RecipeScoreContext } from './scoring.js';

const chicken = ingredientView('chicken', 'Курица', { category: 'Мясо', storageClass: 'MEAT_FISH' });
const rice = ingredientView('rice', 'Рис', { category: 'Крупы', storageClass: 'DRY_GOODS' });
const ingredientsById = mapById([chicken, rice]);

const recipe = recipeView('r-chicken', {
  titleRu: 'Курица с рисом',
  cookMinutes: 25,
  prepMinutes: 10,
  ingredients: [
    recipeIngredient('r-chicken', 'chicken', 'g', 500, { position: 1, isMain: true }),
    recipeIngredient('r-chicken', 'rice', 'g', 200, { position: 2 }),
  ],
});

/** Блюдо с профилем 25/30/45 — ровно целевой баланс. */
const balancedMeal = { nutrition: { kcal: 1000, proteinG: 62.5, fatG: 33.333333333333336, carbsG: 112.5 } };

function context(over: Partial<RecipeScoreContext> = {}): RecipeScoreContext {
  return {
    user: userContext(),
    ingredientsById,
    target: nutritionTarget(),
    recipeCounts: new Map<string, number>(),
    mainIngredientCounts: new Map<string, number>(),
    ...over,
  };
}

describe('соответствие блюд целевому профилю БЖУ', () => {
  it('профиль 25/30/45 против цели 25/30/45 даёт максимальную оценку', () => {
    expect(nutritionFitScore(balancedMeal.nutrition, nutritionTarget())).toBeCloseTo(1, 6);
  });

  it('сильно смещённый профиль оценивается заметно ниже', () => {
    const skewed = { kcal: 740, proteinG: 120, fatG: 20, carbsG: 20 };
    const score = nutritionFitScore(skewed, nutritionTarget());
    expect(score).toBeCloseTo(0.601, 3);
    expect(score).toBeLessThan(1);
  });

  it('отсутствие цели даёт нейтральную оценку 0.5, а не 0', () => {
    expect(nutritionFitScore(balancedMeal.nutrition, null)).toBe(0.5);
    expect(nutritionFitScore(balancedMeal.nutrition, nutritionTarget({ macros: null }))).toBe(0.5);
  });

  it('нулевая калорийность не даёт деления на ноль', () => {
    expect(nutritionFitScore({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 }, nutritionTarget())).toBe(0.5);
  });

  it('оценка ограничена отрезком [0, 1]', () => {
    const extreme = { kcal: 1000, proteinG: 250, fatG: 0, carbsG: 0 };
    const score = nutritionFitScore(extreme, nutritionTarget());
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });
});

describe('ранжирование рецептов', () => {
  it('вклады и итоговая оценка предсказуемы для одинакового входа', () => {
    const scored = scoreRecipe(recipe, context(), balancedMeal);
    expect(scored.parts).toEqual({
      preferenceMatch: 0.15,
      variety: 0.5,
      nutritionFit: 1,
      cookTimeFit: 0.417,
      repetitionPenalty: 0,
      mainIngredientPenalty: 0,
    });
    expect(scored.score).toBe(0.99);
  });

  it('повтор того же рецепта снижает оценку', () => {
    const fresh = scoreRecipe(recipe, context(), balancedMeal);
    const repeated = scoreRecipe(
      recipe,
      context({ recipeCounts: new Map([['r-chicken', 2]]), mainIngredientCounts: new Map([['chicken', 1]]) }),
      balancedMeal,
    );
    expect(repeated.parts.repetitionPenalty).toBe(1);
    expect(repeated.parts.mainIngredientPenalty).toBe(1);
    expect(repeated.score).toBeLessThan(fresh.score);
    expect(repeated.score).toBe(0.14);
  });

  it('при batchCooking штраф за повтор рецепта смягчается', () => {
    const ctx = context({
      user: userContext({ batchCooking: true }),
      recipeCounts: new Map([['r-chicken', 2]]),
      mainIngredientCounts: new Map([['chicken', 1]]),
    });
    const repeated = scoreRecipe(recipe, ctx, balancedMeal);
    const normal = scoreRecipe(
      recipe,
      context({ recipeCounts: new Map([['r-chicken', 2]]), mainIngredientCounts: new Map([['chicken', 1]]) }),
      balancedMeal,
    );
    expect(repeated.score).toBeGreaterThan(normal.score);
  });

  it('при высоком разнообразии batchCooking смягчает повтор слабее', () => {
    const lowVariety = scoreRecipe(
      recipe,
      context({
        user: userContext({ batchCooking: true, varietyLevel: 2 }),
        recipeCounts: new Map([['r-chicken', 2]]),
        mainIngredientCounts: new Map([['chicken', 1]]),
      }),
      balancedMeal,
    );
    const highVariety = scoreRecipe(
      recipe,
      context({
        user: userContext({ batchCooking: true, varietyLevel: 5 }),
        recipeCounts: new Map([['r-chicken', 2]]),
        mainIngredientCounts: new Map([['chicken', 1]]),
      }),
      balancedMeal,
    );
    expect(highVariety.score).toBeLessThan(lowVariety.score);
  });

  it('любимый рецепт получает надбавку', () => {
    const plain = scoreRecipe(recipe, context(), balancedMeal);
    const favourite = scoreRecipe(recipe, context({ user: userContext({ favouriteRecipeIds: ['r-chicken'] }) }), balancedMeal);
    expect(favourite.parts.preferenceMatch).toBe(0.45);
    expect(favourite.score).toBeGreaterThan(plain.score);
  });

  it('любимые продукты и кухня повышают совпадение предпочтений', () => {
    const scored = scoreRecipe(
      recipe,
      context({ user: userContext({ favouriteIngredientIds: ['chicken', 'rice'], cuisines: ['HOME'] }) }),
      balancedMeal,
    );
    expect(scored.parts.preferenceMatch).toBe(0.7);
  });

  it('varietyLevel 1 отключает вклад разнообразия, varietyLevel 5 делает его полным', () => {
    const low = scoreRecipe(recipe, context({ user: userContext({ varietyLevel: 1 }) }), balancedMeal);
    const high = scoreRecipe(recipe, context({ user: userContext({ varietyLevel: 5 }) }), balancedMeal);
    expect(low.parts.variety).toBe(0);
    expect(high.parts.variety).toBe(1);
  });

  it('время готовки относительно лимита влияет на оценку', () => {
    const quick = scoreRecipe(recipe, context(), balancedMeal);
    const long = scoreRecipe(recipeView('r-long', { cookMinutes: 45, prepMinutes: 15, ingredients: recipe.ingredients }), context(), balancedMeal);
    expect(quick.parts.cookTimeFit).toBe(0.417);
    expect(long.parts.cookTimeFit).toBe(0);
  });

  it('отсутствие цели по питанию не ломает ранжирование', () => {
    const scored = scoreRecipe(recipe, context({ target: null }), balancedMeal);
    expect(scored.parts.nutritionFit).toBe(0.5);
    expect(Number.isFinite(scored.score)).toBe(true);
  });

  it('оценка не использует случайность: одинаковый вход даёт идентичный результат', () => {
    const first = scoreRecipe(recipe, context(), balancedMeal);
    const second = scoreRecipe(recipe, context(), balancedMeal);
    expect(second).toEqual(first);
  });
});

describe('стабильный порядок результатов', () => {
  const parts = {
    preferenceMatch: 0,
    variety: 0,
    nutritionFit: 0,
    cookTimeFit: 0,
    repetitionPenalty: 0,
    mainIngredientPenalty: 0,
  };

  it('при равной оценке порядок определяется идентификатором', () => {
    const sorted = sortScored([
      { recipe: recipeView('b'), score: 0.5, parts },
      { recipe: recipeView('a'), score: 0.5, parts },
      { recipe: recipeView('c'), score: 0.7, parts },
    ]);
    expect(sorted.map((item) => item.recipe.id)).toEqual(['c', 'a', 'b']);
  });

  it('исходный массив не изменяется', () => {
    const items = [
      { recipe: recipeView('a'), score: 0.5, parts },
      { recipe: recipeView('b'), score: 0.9, parts },
    ];
    sortScored(items);
    expect(items.map((item) => item.recipe.id)).toEqual(['a', 'b']);
  });
});

describe('подписи приёмов пищи', () => {
  it('русские названия слотов', () => {
    expect(mealLabelRu('BREAKFAST')).toBe('завтрак');
    expect(mealLabelRu('LUNCH')).toBe('обед');
    expect(mealLabelRu('DINNER')).toBe('ужин');
    expect(mealLabelRu('SNACK')).toBe('перекус');
  });
});
