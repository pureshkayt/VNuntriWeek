import { describe, expect, it } from 'vitest';

import { ingredientView, mapById, recipeIngredient, recipeView, unitView } from '../testing/fixtures.js';
import { computeRecipeNutrition, scaleRecipeToGrams, servingKcal } from './scaling.js';

const units = mapById([
  unitView('g', { nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1 }),
  unitView('ml', { nameRu: 'миллилитр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1 }),
  unitView('pcs', { nameRu: 'штука', kind: 'PIECE', gramsEquivalent: 150 }),
  unitView('pinch', { nameRu: 'щепотка', kind: 'OTHER', gramsEquivalent: null }),
]);

const oats = ingredientView('oats', 'Овсяные хлопья', {
  category: 'Крупы',
  storageClass: 'DRY_GOODS',
  nutrition: { perBase: 100, kcal: 379, proteinG: 13.5, fatG: 7.1, carbsG: 66.9, fiberG: 10, sugarG: 1, saturatedFatG: 1.2, saltG: 0, confidence: 'EXACT', sourceName: 'Справочник СКУТ' },
});
const milk = ingredientView('milk', 'Молоко 2.5 %', {
  category: 'Молочные продукты',
  storageClass: 'DAIRY',
  nutrition: { perBase: 100, kcal: 52, proteinG: 2.9, fatG: 2.5, carbsG: 4.7, fiberG: 0, sugarG: 4.7, saturatedFatG: 1.6, saltG: 0.1, confidence: 'EXACT', sourceName: 'Справочник СКУТ' },
});
const appleKnown = ingredientView('apple', 'Яблоко', {
  category: 'Фрукты',
  storageClass: 'FRESH_PRODUCE',
  nutrition: { perBase: 100, kcal: 52, proteinG: 0.4, fatG: 0.2, carbsG: 14, fiberG: 2.4, sugarG: 10, saturatedFatG: 0, saltG: 0, confidence: 'ESTIMATED', sourceName: 'Справочник СКУТ' },
});
const appleUnknown = ingredientView('apple', 'Яблоко', {
  category: 'Фрукты',
  storageClass: 'FRESH_PRODUCE',
  nutritionKnown: false,
  nutrition: null,
});
const salt = ingredientView('salt', 'Соль', { category: 'Прочее', storageClass: 'CONDIMENTS', nutrition: null });

const porridge = recipeView('r-porridge', {
  titleRu: 'Овсяная каша с яблоком',
  category: 'BREAKFAST',
  servingsDefault: 4,
  ingredients: [
    recipeIngredient('r-porridge', 'oats', 'g', 400, { position: 1, isMain: true }),
    recipeIngredient('r-porridge', 'milk', 'ml', 800, { position: 2 }),
    recipeIngredient('r-porridge', 'apple', 'pcs', 2, { position: 3 }),
    recipeIngredient('r-porridge', 'salt', 'pinch', 2, { position: 4, isOptional: true }),
  ],
});

const lookupsLoose = { unitsById: units, ingredientsById: mapById([oats, milk, appleUnknown, salt]) };
const lookupsFull = { unitsById: units, ingredientsById: mapById([oats, milk, appleKnown, salt]) };

describe('масштабирование рецепта в граммы', () => {
  it('количество пересчитывается пропорционально порциям', () => {
    const scaled = scaleRecipeToGrams(porridge, 2, lookupsFull);
    expect(scaled.servings).toBe(2);
    expect(scaled.lines.map((line) => [line.ingredientId, line.grams])).toEqual([
      ['oats', 200],
      ['milk', 400],
      ['apple', 150],
      ['salt', 0],
    ]);
    expect(scaled.totalGrams).toBe(750);
  });

  it('штуки переводятся по справочному весу, объём — помечается приближением', () => {
    const scaled = scaleRecipeToGrams(porridge, 2, lookupsFull);
    const apple = scaled.lines.find((line) => line.ingredientId === 'apple');
    const milkLine = scaled.lines.find((line) => line.ingredientId === 'milk');
    expect(apple?.approximateUnit).toBe(false);
    expect(milkLine?.approximateUnit).toBe(true);
    expect(milkLine?.gramsExact).toBe(400);
  });

  it('непереводимая единица («щепотка») не превращается в граммы', () => {
    const scaled = scaleRecipeToGrams(porridge, 2, lookupsFull);
    const saltLine = scaled.lines.find((line) => line.ingredientId === 'salt');
    expect(saltLine?.massUnknown).toBe(true);
    expect(saltLine?.grams).toBe(0);
    expect(saltLine?.gramsExact).toBe(1);
    expect(scaled.unconvertibleGrams).toBe(1);
  });

  it('справочная масса ингредиента переводит «штуку» без веса единицы (честное приближение)', () => {
    const unitsWithRawPiece = mapById([
      unitView('pcsRaw', { nameRu: 'штука', kind: 'PIECE', gramsEquivalent: null, mlEquivalent: null }),
    ]);
    const egg = ingredientView('egg', 'Яйцо куриное', {
      category: 'Яйца',
      storageClass: 'DAIRY',
      unitMassGrams: 65,
    });
    const omelette = recipeView('r-omelette', {
      titleRu: 'Омлет',
      category: 'BREAKFAST',
      servingsDefault: 1,
      ingredients: [recipeIngredient('r-omelette', 'egg', 'pcsRaw', 2, { position: 1, isMain: true })],
    });

    const scaled = scaleRecipeToGrams(omelette, 2, {
      unitsById: unitsWithRawPiece,
      ingredientsById: mapById([egg]),
    });
    const line = scaled.lines[0];
    // 2 яйца на порцию × 2 порции × 65 г справочной массы.
    expect(line?.gramsExact).toBe(260);
    expect(line?.grams).toBe(260);
    expect(line?.approximateUnit).toBe(true);
    expect(line?.massUnknown).toBe(false);
    expect(scaled.unconvertibleGrams).toBe(0);

    // Без справочной массы позиция остаётся непереводимой — мы не выдумываем вес.
    const withoutMass = ingredientView('egg', 'Яйцо куриное', { category: 'Яйца', storageClass: 'DAIRY' });
    const strict = scaleRecipeToGrams(omelette, 2, {
      unitsById: unitsWithRawPiece,
      ingredientsById: mapById([withoutMass]),
    });
    expect(strict.lines[0]?.massUnknown).toBe(true);
    expect(strict.unconvertibleGrams).toBe(4);
  });

  it('масса округляется вверх, а не до ближайшего', () => {
    const recipe = recipeView('r-round', {
      servingsDefault: 4,
      ingredients: [recipeIngredient('r-round', 'oats', 'g', 333)],
    });
    const scaled = scaleRecipeToGrams(recipe, 3, lookupsFull);
    const line = scaled.lines[0];
    expect(line?.gramsExact).toBeCloseTo(249.75, 6);
    expect(line?.grams).toBe(250);
  });

  it('отсутствующий ингредиент фиксируется, а не подменяется нулём', () => {
    const recipe = recipeView('r-missing', {
      servingsDefault: 2,
      ingredients: [recipeIngredient('r-missing', 'unknown-ingredient', 'g', 100)],
    });
    const scaled = scaleRecipeToGrams(recipe, 2, lookupsFull);
    expect(scaled.unconvertibleGrams).toBe(100);
    expect(scaled.lines[0]?.ingredientNameRu).toBe('неизвестный ингредиент');
  });
});

describe('КБЖУ блюда', () => {
  it('ценность считается только по ингредиентам с подтверждёнными данными', () => {
    const nutrition = computeRecipeNutrition({ recipe: porridge, servings: 2, lookups: lookupsLoose });
    expect(nutrition.total).toEqual({ kcal: 966, proteinG: 39, fatG: 24, carbsG: 153 });
    expect(nutrition.perServing).toEqual({ kcal: 483, proteinG: 19, fatG: 12, carbsG: 76 });
    expect(nutrition.exact).toBe(false);
    expect(nutrition.unknownShare).toBe(0.2);
  });

  it('при полных, но оценочных данных значения остаются приблизительными', () => {
    const recipeFull = recipeView('r-porridge-full', {
      titleRu: 'Овсяная каша (полные данные)',
      category: 'BREAKFAST',
      servingsDefault: 4,
      ingredients: [
        recipeIngredient('r-porridge-full', 'oats', 'g', 400, { position: 1, isMain: true }),
        recipeIngredient('r-porridge-full', 'milk', 'ml', 800, { position: 2 }),
        recipeIngredient('r-porridge-full', 'apple', 'pcs', 2, { position: 3 }),
      ],
    });
    const nutrition = computeRecipeNutrition({ recipe: recipeFull, servings: 4, lookups: lookupsFull });
    expect(nutrition.total).toEqual({ kcal: 2088, proteinG: 78, fatG: 49, carbsG: 347 });
    expect(nutrition.perServing).toEqual({ kcal: 522, proteinG: 20, fatG: 12, carbsG: 87 });
    expect(nutrition.exact).toBe(false);
    expect(nutrition.unknownShare).toBe(0);
    expect(servingKcal(nutrition)).toBe(522);
  });

  it('доля неизвестной массы reported отдельно и не равна нулю «по умолчанию»', () => {
    const nutrition = computeRecipeNutrition({ recipe: porridge, servings: 4, lookups: lookupsLoose });
    const scaled = scaleRecipeToGrams(porridge, 4, lookupsLoose);
    const appleGrams = scaled.lines.find((line) => line.ingredientId === 'apple')?.grams ?? 0;
    expect(nutrition.unknownShare).toBeCloseTo(appleGrams / scaled.totalGrams, 3);
    expect(nutrition.unknownShare).toBeGreaterThan(0);
  });

  it('подтверждённая ценность рецепта имеет приоритет над расчётом по ингредиентам', () => {
    const nutrition = computeRecipeNutrition({
      recipe: porridge,
      servings: 4,
      lookups: lookupsLoose,
      declaredNutritionPer100: { perBase: 100, kcal: 120, proteinG: 6, fatG: 3, carbsG: 18 },
    });
    // Масса блюда 1500 г → коэффициент 15
    expect(nutrition.total).toEqual({ kcal: 1800, proteinG: 90, fatG: 45, carbsG: 270 });
    expect(nutrition.perServing).toEqual({ kcal: 450, proteinG: 23, fatG: 11, carbsG: 68 });
    expect(nutrition.exact).toBe(true);
    expect(nutrition.unknownShare).toBe(0);
  });

  it('нулевые порции отвергаются как некорректный вход', () => {
    expect(() => computeRecipeNutrition({ recipe: porridge, servings: 0, lookups: lookupsFull })).toThrow();
  });

  it('servingKcal безопасен при нулевом числе порций', () => {
    expect(
      servingKcal({
        perServing: { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 },
        total: { kcal: 2088, proteinG: 78, fatG: 49, carbsG: 347 },
        servings: 0,
        exact: true,
        unknownShare: 0,
      }),
    ).toBe(0);
  });

  it('расчёт детерминирован', () => {
    const first = computeRecipeNutrition({ recipe: porridge, servings: 3, lookups: lookupsLoose });
    const second = computeRecipeNutrition({ recipe: porridge, servings: 3, lookups: lookupsLoose });
    expect(second).toEqual(first);
  });
});
