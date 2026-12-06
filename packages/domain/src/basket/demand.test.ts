import { describe, expect, it } from 'vitest';

import { NOW, ingredientView, mapById, recipeIngredient, recipeView, unitView, userContext } from '../testing/fixtures.js';
import type { PlanDraft } from '../types.js';
import { aggregateDemand, applyPantry, snackShare, type DemandAggregate } from './demand.js';

const units = mapById([
  unitView('g', { nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1 }),
  unitView('ml', { nameRu: 'миллилитр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1 }),
  unitView('piece', { nameRu: 'штука', kind: 'PIECE', gramsEquivalent: null, mlEquivalent: null }),
]);

const oats = ingredientView('oats', 'Овсяные хлопья', { storageClass: 'DRY_GOODS' });
const milk = ingredientView('milk', 'Молоко 2.5 %', { storageClass: 'DAIRY' });
const chicken = ingredientView('chicken', 'Курица', { storageClass: 'MEAT_FISH' });
const rice = ingredientView('rice', 'Рис', { storageClass: 'DRY_GOODS' });
const garlic = ingredientView('garlic', 'Чеснок', { storageClass: 'FRESH_PRODUCE' });

const ingredientsById = mapById([oats, milk, chicken, rice, garlic]);
const lookups = { unitsById: units, ingredientsById };

const rPorridge = recipeView('r-porridge', {
  titleRu: 'Каша овсяная',
  servingsDefault: 4,
  ingredients: [
    recipeIngredient('r-porridge', 'oats', 'g', 400, { isMain: true }),
    recipeIngredient('r-porridge', 'milk', 'ml', 800),
  ],
});
const rChicken = recipeView('r-chicken', {
  titleRu: 'Курица с рисом',
  servingsDefault: 4,
  ingredients: [
    recipeIngredient('r-chicken', 'chicken', 'g', 800, { isMain: true }),
    recipeIngredient('r-chicken', 'rice', 'g', 400),
  ],
});
const rGarlic = recipeView('r-garlic', {
  titleRu: 'Хлеб с чесноком',
  servingsDefault: 2,
  ingredients: [recipeIngredient('r-garlic', 'garlic', 'piece', 10, { isMain: true })],
});

const recipesById = mapById([rPorridge, rChicken, rGarlic]);

function planDraft(over: Partial<PlanDraft> = {}): PlanDraft {
  return {
    daysCount: 7,
    householdSize: 2,
    startDate: NOW,
    meals: [{ dayIndex: 0, mealType: 'LUNCH', recipeId: 'r-chicken', servings: 4, manual: false }],
    nutrition: null,
    totalCookMinutesPerDay: [],
    decisionLog: [],
    warnings: [],
    inputChecksum: 'test',
    ...over,
  };
}

function demandOf(aggregate: DemandAggregate, ingredientId: string) {
  const entry = aggregate.demands.get(ingredientId);
  if (!entry) throw new Error(`Нет спроса по ингредиенту ${ingredientId}`);
  return entry;
}

describe('aggregateDemand', () => {
  it('складывает спрос по всем блюдам плана', () => {
    const plan = planDraft({
      meals: [
        { dayIndex: 0, mealType: 'BREAKFAST', recipeId: 'r-porridge', servings: 2, manual: false },
        { dayIndex: 1, mealType: 'BREAKFAST', recipeId: 'r-porridge', servings: 2, manual: false },
      ],
    });

    const result = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });

    // servings 2 при servingsDefault 4 → ×0.5: 200 г хлопьев и 400 мл молока на блюдо.
    const oatsDemand = demandOf(result, 'oats');
    expect(oatsDemand.requiredGrams).toBe(400);
    expect(oatsDemand.ingredientNameRu).toBe('Овсяные хлопья');
    expect(oatsDemand.storageClass).toBe('DRY_GOODS');
    expect(oatsDemand.usedBy).toHaveLength(2);
    expect(oatsDemand.usedBy[0]?.grams).toBe(200);
    expect(demandOf(result, 'milk').requiredGrams).toBe(800);
    expect(result.warnings).toEqual([]);
    // Молоко отмеряется в мл: 1 мл ≈ 1 г — приближение, о котором говорим openly.
    expect(result.decisions).toEqual([
      {
        subjectType: 'ingredient',
        subjectId: 'milk',
        code: 'APPROXIMATE_UNIT',
        messageRu: '«Молоко 2.5 %»: мера переведена в граммы приблизительно (по справочному весу единицы или 1 мл ≈ 1 г)',
        meta: { approximateGrams: 400 },
      },
    ]);
  });

  it('сообщает о рецепте, которого нет в каталоге', () => {
    const plan = planDraft({
      meals: [{ dayIndex: 0, mealType: 'LUNCH', recipeId: 'r-unknown', servings: 4, manual: false }],
    });

    const result = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });

    expect(result.demands.size).toBe(0);
    expect(result.warnings[0]).toContain('не найден в каталоге');
  });

  it('не теряет меру без справочного веса, но помечает её отдельно', () => {
    const plan = planDraft({
      meals: [{ dayIndex: 0, mealType: 'LUNCH', recipeId: 'r-garlic', servings: 2, manual: false }],
    });

    const result = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });

    expect(result.demands.size).toBe(0);
    expect(result.warnings[0]).toContain('нельзя перевести в граммы');
    expect(result.decisions[0]).toMatchObject({
      subjectType: 'ingredient',
      subjectId: 'garlic',
      code: 'NO_CANDIDATES',
    });
    expect(result.decisions[0]?.messageRu).toContain('нужна масса единицы измерения');
  });

  it('разделяет спрос по ингредиентам, а не по рецептам', () => {
    const plan = planDraft({
      meals: [
        { dayIndex: 0, mealType: 'LUNCH', recipeId: 'r-chicken', servings: 4, manual: false },
        { dayIndex: 1, mealType: 'DINNER', recipeId: 'r-chicken', servings: 2, manual: false },
      ],
    });

    const result = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });

    // 800 г курицы на 4 порции + 400 г на 2 порции.
    expect(demandOf(result, 'chicken').requiredGrams).toBe(1200);
    expect(demandOf(result, 'rice').requiredGrams).toBe(600);
    expect(demandOf(result, 'chicken').usedBy.map((entry) => entry.mealType)).toEqual(['LUNCH', 'DINNER']);
  });
});

describe('applyPantry', () => {
  it('уменьшает спрос на то, что уже есть у пользователя', () => {
    const plan = planDraft();
    const aggregated = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });
    const user = userContext({ pantry: [{ ingredientId: 'chicken', quantityGrams: 500, expiryDate: null }] });

    const applied = applyPantry(aggregated.demands, user, plan);

    expect(applied.covered.get('chicken')).toBe(500);
    expect(applied.warnings).toEqual([]);
    expect(applied.decisions[0]).toMatchObject({
      subjectType: 'ingredient',
      subjectId: 'chicken',
      code: 'PANTRY_COVERED',
      meta: { grams: 500, remainingGrams: 300 },
    });
    expect(applied.decisions[0]?.messageRu).toContain('не нужно покупать');
  });

  it('не учитывает просроченный продукт и честно об этом говорит', () => {
    const plan = planDraft();
    const aggregated = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });
    const user = userContext({
      pantry: [{ ingredientId: 'chicken', quantityGrams: 900, expiryDate: new Date(NOW.getTime() - 86_400_000) }],
    });

    const applied = applyPantry(aggregated.demands, user, plan);

    expect(applied.covered.size).toBe(0);
    expect(applied.warnings[0]).toContain('просрочен');
  });

  it('при сроке в середине недели учитывает долю, пропорциональную дням', () => {
    const plan = planDraft({ daysCount: 7 });
    const aggregated = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });
    const user = userContext({
      pantry: [{ ingredientId: 'chicken', quantityGrams: 700, expiryDate: new Date(NOW.getTime() + 3 * 86_400_000) }],
    });

    const applied = applyPantry(aggregated.demands, user, plan);

    // 3 дня из 7 → floor(700 × 3 / 7) = 300 г.
    expect(applied.covered.get('chicken')).toBe(300);
    expect(applied.warnings[0]).toContain('учтено 300 г из 700 г');
  });

  it('не создаёт отрицательного спроса, когда кладовой больше, чем нужно', () => {
    const plan = planDraft();
    const aggregated = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });
    const user = userContext({ pantry: [{ ingredientId: 'chicken', quantityGrams: 1000, expiryDate: null }] });

    const applied = applyPantry(aggregated.demands, user, plan);

    expect(applied.covered.get('chicken')).toBe(800);
    expect(applied.decisions[0]?.meta?.remainingGrams).toBe(0);
  });

  it('складывает несколько записей кладового по одному ингредиенту', () => {
    const plan = planDraft();
    const aggregated = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });
    const user = userContext({
      pantry: [
        { ingredientId: 'chicken', quantityGrams: 300, expiryDate: new Date(NOW.getTime() + 2 * 86_400_000) },
        { ingredientId: 'chicken', quantityGrams: 400, expiryDate: new Date(NOW.getTime() + 9 * 86_400_000) },
      ],
    });

    const applied = applyPantry(aggregated.demands, user, plan);

    // Берётся позднейшая дата срока: 700 г на весь период плана.
    expect(applied.covered.get('chicken')).toBe(700);
    expect(applied.warnings).toEqual([]);
  });

  it('игнорирует кладовую по ингредиентам, которых нет в спросе', () => {
    const plan = planDraft();
    const aggregated = aggregateDemand({ plan, recipesById, ingredientsById, user: userContext(), lookups, now: NOW });
    const user = userContext({ pantry: [{ ingredientId: 'garlic', quantityGrams: 100, expiryDate: null }] });

    const applied = applyPantry(aggregated.demands, user, plan);

    expect(applied.covered.size).toBe(0);
    expect(applied.decisions).toEqual([]);
  });
});

describe('snackShare', () => {
  it('возвращает долю спроса, приходящуюся на перекусы', () => {
    expect(
      snackShare({
        requiredGrams: 800,
        usedBy: [
          { mealType: 'LUNCH', grams: 600 },
          { mealType: 'SNACK', grams: 200 },
        ],
      }),
    ).toBe(0.25);
  });

  it('даёт 0 при нулевом спросе', () => {
    expect(snackShare({ requiredGrams: 0, usedBy: [{ mealType: 'SNACK', grams: 0 }] })).toBe(0);
  });
});

describe('бытовая поваренка не попадает в список покупок', () => {
  it('соль и сахар исключены из спроса, остальные ингредиенты остаются', () => {
    const salt = ingredientView('salt_table', 'Соль пищевая', { storageClass: 'DRY_GOODS' });
    const sugar = ingredientView('sugar_white', 'Сахар-песок', { storageClass: 'DRY_GOODS' });
    const allIngredients = mapById([...ingredientsById.values(), salt, sugar]);
    const rSoup = recipeView('r-soup', {
      titleRu: 'Суп с солью и сахаром',
      servingsDefault: 2,
      ingredients: [
        recipeIngredient('r-soup', 'oats', 'g', 100, { isMain: true }),
        recipeIngredient('r-soup', 'salt_table', 'g', 5),
        recipeIngredient('r-soup', 'sugar_white', 'g', 3),
      ],
    });
    const result = aggregateDemand({
      plan: planDraft({ meals: [{ dayIndex: 0, mealType: 'LUNCH', recipeId: 'r-soup', servings: 2, manual: false }] }),
      recipesById: mapById([rSoup]),
      ingredientsById: allIngredients,
      lookups: { unitsById: units, ingredientsById: allIngredients },
      user: userContext({ pantry: [] }),
      now: NOW,
    });
    expect(result.demands.has('salt_table')).toBe(false);
    expect(result.demands.has('sugar_white')).toBe(false);
    expect(result.demands.has('oats')).toBe(true);
  });
});
