import { describe, expect, it } from 'vitest';

import { ingredientView, mapById, nutritionTarget, recipeIngredient, recipeView, unitView, userContext } from '../testing/fixtures.js';
import type { NutritionTarget, RecipeView } from '../types.js';
import { computeRecipeNutrition } from '../recipes/scaling.js';
import { buildPlan, mealMinutes, planDailyAverageKcal } from './plan-builder.js';

const units = mapById([
  unitView('g', { nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1 }),
  unitView('ml', { nameRu: 'миллилитр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1 }),
]);

const oats = ingredientView('oats', 'Овсяные хлопья', {
  category: 'Крупы',
  storageClass: 'DRY_GOODS',
  nutrition: { perBase: 100, kcal: 400, proteinG: 15, fatG: 8, carbsG: 70, fiberG: 10, sugarG: 1, saturatedFatG: 1.2, saltG: 0, confidence: 'EXACT', sourceName: 'test' },
});
const milk = ingredientView('milk', 'Молоко 2.5 %', {
  category: 'Молочные продукты',
  storageClass: 'DAIRY',
  allergenCodes: ['lactose'],
  nutrition: { perBase: 100, kcal: 60, proteinG: 3, fatG: 3, carbsG: 5, fiberG: 0, sugarG: 4.7, saturatedFatG: 1.6, saltG: 0.1, confidence: 'EXACT', sourceName: 'test' },
});
const chicken = ingredientView('chicken', 'Курица', {
  category: 'Мясо',
  storageClass: 'MEAT_FISH',
  nutrition: { perBase: 100, kcal: 200, proteinG: 30, fatG: 8, carbsG: 0, fiberG: 0, sugarG: 0, saturatedFatG: 2.5, saltG: 0.1, confidence: 'EXACT', sourceName: 'test' },
});
const rice = ingredientView('rice', 'Рис', {
  category: 'Крупы',
  storageClass: 'DRY_GOODS',
  nutrition: { perBase: 100, kcal: 130, proteinG: 3, fatG: 0, carbsG: 28, fiberG: 1, sugarG: 0, saturatedFatG: 0, saltG: 0, confidence: 'EXACT', sourceName: 'test' },
});
const carrot = ingredientView('carrot', 'Морковь', {
  category: 'Овощи',
  storageClass: 'FRESH_PRODUCE',
  nutrition: { perBase: 100, kcal: 40, proteinG: 1, fatG: 0, carbsG: 10, fiberG: 2.8, sugarG: 4.7, saturatedFatG: 0, saltG: 0.07, confidence: 'EXACT', sourceName: 'test' },
});
const bread = ingredientView('bread', 'Хлеб ржаной', {
  category: 'Хлеб',
  storageClass: 'DRY_GOODS',
  allergenCodes: ['gluten'],
  nutrition: { perBase: 100, kcal: 250, proteinG: 8, fatG: 2, carbsG: 50, fiberG: 6, sugarG: 3, saturatedFatG: 0.4, saltG: 1.2, confidence: 'EXACT', sourceName: 'test' },
});
const spice = ingredientView('spice', 'Смесь специй', {
  category: 'Прочее',
  storageClass: 'CONDIMENTS',
  nutritionKnown: false,
  nutrition: null,
});

const lookups = { unitsById: units, ingredientsById: mapById([oats, milk, chicken, rice, carrot, bread, spice]) };

const rPorridge = recipeView('r-porridge', {
  titleRu: 'Каша овсяная на молоке',
  category: 'BREAKFAST',
  servingsDefault: 4,
  cookMinutes: 20,
  prepMinutes: 10,
  ingredients: [
    recipeIngredient('r-porridge', 'oats', 'g', 400, { position: 1, isMain: true }),
    recipeIngredient('r-porridge', 'milk', 'ml', 800, { position: 2 }),
  ],
});
const rChicken = recipeView('r-chicken', {
  titleRu: 'Курица с рисом',
  category: 'MAIN',
  servingsDefault: 4,
  cookMinutes: 20,
  prepMinutes: 10,
  ingredients: [
    recipeIngredient('r-chicken', 'chicken', 'g', 800, { position: 1, isMain: true }),
    recipeIngredient('r-chicken', 'rice', 'g', 300, { position: 2 }),
  ],
});
const rSalad = recipeView('r-salad', {
  titleRu: 'Салат из моркови',
  category: 'SALAD',
  servingsDefault: 4,
  cookMinutes: 10,
  prepMinutes: 20,
  ingredients: [
    recipeIngredient('r-salad', 'carrot', 'g', 400, { position: 1, isMain: true }),
    recipeIngredient('r-salad', 'bread', 'g', 200, { position: 2 }),
  ],
});
const rSpice = recipeView('r-spice', {
  titleRu: 'Курица со специями',
  category: 'MAIN',
  servingsDefault: 4,
  ingredients: [
    recipeIngredient('r-spice', 'chicken', 'g', 600, { position: 1, isMain: true }),
    recipeIngredient('r-spice', 'spice', 'g', 100, { position: 2 }),
  ],
});

const smallSet = [rPorridge, rChicken, rSalad];

/** Недельный набор: 4 завтрака и 7 блюд на обед/ужин — хватает без нарушения лимита повторов. */
const extraMains: RecipeView[] = ['beet', 'carrot', 'bread', 'rice', 'chicken', 'oats', 'milk'].map((ingredientId, index) =>
  recipeView(`m-${index + 1}`, {
    titleRu: `Основное блюдо ${index + 1}`,
    category: index % 2 === 0 ? 'MAIN' : 'SALAD',
    ingredients: [
      recipeIngredient(`m-${index + 1}`, ingredientId, 'g', 400 + 20 * index, { position: 1, isMain: true }),
      recipeIngredient(`m-${index + 1}`, 'carrot', 'g', 150 + 10 * index, { position: 2 }),
    ],
  }),
);
const extraBreakfasts: RecipeView[] = [1, 2, 3].map((index) =>
  recipeView(`b-${index}`, {
    titleRu: `Завтрак ${index}`,
    category: 'BREAKFAST',
    ingredients: [
      recipeIngredient(`b-${index}`, index === 1 ? 'bread' : index === 2 ? 'rice' : 'carrot', 'g', 300 + 50 * index, { position: 1, isMain: true }),
      recipeIngredient(`b-${index}`, 'milk', 'ml', 300, { position: 2 }),
    ],
  }),
);
const weekSet = [rPorridge, ...extraBreakfasts, ...extraMains];

interface PlanInputLike {
  user: ReturnType<typeof userContext>;
  recipes: readonly RecipeView[];
  lookups: typeof lookups;
  target: NutritionTarget | null;
  startDate: Date;
  daysCount?: number;
  lockedMeals?: { dayIndex: number; mealType: 'BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACK'; recipeId: string; servings: number }[];
}

function planInput(over: Partial<PlanInputLike> = {}): PlanInputLike {
  return {
    user: userContext(),
    recipes: smallSet,
    lookups,
    target: nutritionTarget(),
    startDate: new Date('2026-03-16T00:00:00.000Z'),
    daysCount: 1,
    ...over,
  };
}

function usageCounts(meals: { recipeId: string }[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const meal of meals) counts.set(meal.recipeId, (counts.get(meal.recipeId) ?? 0) + 1);
  return counts;
}

describe('недельный рацион: состав и детерминизм', () => {
  it('одинаковый вход даёт идентичный рацион', () => {
    const first = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const second = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    expect(second.meals).toEqual(first.meals);
    expect(second.inputChecksum).toBe(first.inputChecksum);
    expect(second.decisionLog).toEqual(first.decisionLog);
    expect(second.nutrition).toEqual(first.nutrition);
  });

  it('контрольная сумма входа меняется при изменении настроек', () => {
    const base = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const differentVariety = buildPlan(planInput({ daysCount: 7, recipes: weekSet, user: userContext({ varietyLevel: 5 }) }));
    const differentDays = buildPlan(planInput({ daysCount: 5, recipes: weekSet }));
    expect(differentVariety.inputChecksum).not.toBe(base.inputChecksum);
    expect(differentDays.inputChecksum).not.toBe(base.inputChecksum);
  });

  it('неделя из трёх приёмов пищи: 21 блюдо, по 7 на каждый слот', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    expect(plan.daysCount).toBe(7);
    expect(plan.meals.length).toBe(21);
    for (const slot of ['BREAKFAST', 'LUNCH', 'DINNER'] as const) {
      expect(plan.meals.filter((meal) => meal.mealType === slot).length).toBe(7);
    }
    expect(plan.meals.some((meal) => meal.mealType === 'SNACK')).toBe(false);
    expect(plan.totalCookMinutesPerDay.length).toBe(7);
    expect(plan.totalCookMinutesPerDay.map((day) => day.minutes).every((minutes) => minutes > 0)).toBe(true);
  });

  it('число порций в блюде равно размеру домохозяйства', () => {
    const plan = buildPlan(planInput({ user: userContext({ householdSize: 4 }) }));
    expect(plan.householdSize).toBe(4);
    expect(plan.meals.every((meal) => meal.servings === 4)).toBe(true);
  });

  it('перекус появляется только при четырёх и более приёмах пищи', () => {
    const threeMeals = buildPlan(planInput({ recipes: [...weekSet, recipeView('snack-1', { titleRu: 'Творог', category: 'SNACK', ingredients: [recipeIngredient('snack-1', 'bread', 'g', 100, { isMain: true })] })] }));
    expect(threeMeals.meals.some((meal) => meal.mealType === 'SNACK')).toBe(false);

    const fourMeals = buildPlan(planInput({ recipes: [...weekSet, recipeView('snack-1', { titleRu: 'Творог', category: 'SNACK', ingredients: [recipeIngredient('snack-1', 'bread', 'g', 100, { isMain: true })] })], user: userContext({ mealsPerDay: 4 }) }));
    expect(fourMeals.meals.filter((meal) => meal.mealType === 'SNACK').length).toBe(1);
  });

  it('отключённые приёмы пищи дают пустой рацион с объяснением', () => {
    const plan = buildPlan(planInput({ user: userContext({ useBreakfast: false, useLunch: false, useDinner: false, useSnacks: false }) }));
    expect(plan.meals).toEqual([]);
    expect(plan.warnings.some((warning) => warning.includes('рацион пуст'))).toBe(true);
  });

  it('пустой каталог рецептов не приводит к исключению, а фиксируется', () => {
    const plan = buildPlan(planInput({ recipes: [] }));
    expect(plan.meals).toEqual([]);
    expect(plan.warnings.some((warning) => warning.includes('Нет подходящих рецептов'))).toBe(true);
  });

  it('каждый слот получает объяснение выбора в журнале решений', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    expect(plan.decisionLog.filter((item) => item.subjectType === 'meal').length).toBe(plan.meals.length);
    const firstDayMeal = plan.decisionLog[0];
    expect(firstDayMeal?.code).toBe('PREFERENCE_MATCH');
    expect(firstDayMeal?.messageRu).toContain('день 1');
    expect(firstDayMeal?.messageRu).toContain('оценка');
  });
});

describe('разнообразие и лимит повторов', () => {
  it('достаточный каталог позволяет уложиться в лимит повторений', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const counts = usageCounts(plan.meals);
    for (const [recipeId, count] of counts) {
      expect(count, `рецепт ${recipeId} использован ${count} раз`).toBeLessThanOrEqual(2);
    }
    expect(plan.usedRecipesCount).toBe(counts.size);
    expect(plan.warnings.some((warning) => warning.includes('меньше, чем нужно'))).toBe(false);
  });

  it('обед и ужин не превращаются в одно и то же блюдо', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const distinctForDay = (dayIndex: number): number =>
      new Set(plan.meals.filter((meal) => meal.dayIndex === dayIndex).map((meal) => meal.recipeId)).size;
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      expect(distinctForDay(dayIndex)).toBe(3);
    }
  });

  it('нехватка рецептов помечается предупреждением и разрешённым повтором', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: [rChicken] }));
    expect(plan.warnings.some((warning) => warning.includes('меньше, чем нужно'))).toBe(true);
    expect(usageCounts(plan.meals).get('r-chicken')).toBe(14);
  });
});

describe('лимит времени готовки', () => {
  it('время дня суммируется и лимит контролируется', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const totalMinutes = plan.totalCookMinutesPerDay.reduce((sum, day) => sum + day.minutes, 0);
    expect(totalMinutes).toBe(plan.meals.reduce((sum, meal) => {
      const recipe = weekSet.find((item) => item.id === meal.recipeId);
      return sum + (recipe ? mealMinutes(recipe) : 0);
    }, 0));
    expect(plan.warnings.some((warning) => warning.includes('превышает лимит'))).toBe(false);
  });

  it('при нехватке времени выбирается самое быстрое блюдо и фиксируется причина', () => {
    const plan = buildPlan(planInput({ daysCount: 1, user: userContext({ maxCookMinutesPerDay: 30 }) }));
    expect(plan.meals.length).toBe(3);
    expect(plan.warnings.some((warning) => warning.includes('не влезает в остаток времени'))).toBe(true);
    expect(plan.warnings.some((warning) => warning.includes('превышает лимит'))).toBe(true);
    expect(plan.rejectedCandidates.length).toBeGreaterThan(0);
    expect(plan.rejectedCandidates[0]?.reason).toContain('не помещается в оставшееся время дня');
  });

  it('плотный день остаётся в лимите, если блюда короткие', () => {
    const plan = buildPlan(planInput({ daysCount: 1, recipes: [rPorridge, rSalad, rSalad], user: userContext({ maxCookMinutesPerDay: 90 }) }));
    expect(plan.totalCookMinutesPerDay[0]?.minutes).toBeLessThanOrEqual(90);
    expect(plan.warnings.some((warning) => warning.includes('превышает лимит'))).toBe(false);
  });
});

describe('закреплённые вручную блюда', () => {
  it('ручной выбор не перестраивается алгоритмом', () => {
    const plan = buildPlan(
      planInput({
        daysCount: 7,
        recipes: weekSet,
        lockedMeals: [{ dayIndex: 2, mealType: 'LUNCH', recipeId: 'r-porridge', servings: 3 }],
      }),
    );
    const locked = plan.meals.find((meal) => meal.dayIndex === 2 && meal.mealType === 'LUNCH');
    expect(locked?.recipeId).toBe('r-porridge');
    expect(locked?.servings).toBe(3);
    expect(locked?.manual).toBe(true);
    expect(plan.meals.filter((meal) => meal.manual).length).toBe(1);
    const decision = plan.decisionLog.find((item) => item.subjectId === '2:LUNCH:r-porridge');
    expect(decision?.messageRu).toContain('закреплено вручную');
  });

  it('ручной выбор несуществующего рецепта игнорируется без падения', () => {
    const plan = buildPlan(
      planInput({
        daysCount: 1,
        lockedMeals: [{ dayIndex: 0, mealType: 'BREAKFAST', recipeId: 'r-missing', servings: 2 }],
      }),
    );
    expect(plan.meals.filter((meal) => meal.manual).length).toBe(0);
    expect(plan.meals.filter((meal) => meal.mealType === 'BREAKFAST').length).toBe(1);
  });
});

describe('итоги по калориям и БЖУ', () => {
  it('итог недели равен сумме выбранных блюд', () => {
    const plan = buildPlan(planInput({ daysCount: 1 }));
    const expected = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 };
    for (const meal of plan.meals) {
      const recipe = smallSet.find((item) => item.id === meal.recipeId);
      if (!recipe) continue;
      const nutrition = computeRecipeNutrition({ recipe, servings: meal.servings, lookups });
      expected.kcal += nutrition.total.kcal;
      expected.proteinG += nutrition.total.proteinG;
      expected.fatG += nutrition.total.fatG;
      expected.carbsG += nutrition.total.carbsG;
    }
    // Каша (1040 ккал) + курица с рисом (995) + салат (330) = 2365 ккал.
    expect(plan.nutrition?.total).toEqual({ kcal: 2365, proteinG: 177, fatG: 62, carbsG: 272 });
    expect(plan.nutrition?.total).toEqual(expected);
    expect(plan.nutrition?.exact).toBe(false); // fixture uses ESTIMATED food composition
    expect(plan.nutrition?.unknownShare).toBe(0);
    expect(planDailyAverageKcal(plan)).toBe(2365);
  });

  it('среднее на день считается по фактическому плану недели', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const average = planDailyAverageKcal(plan);
    expect(average).not.toBeNull();
    expect(average).toBe(Math.round((plan.nutrition?.total.kcal ?? 0) / 7));
    expect(average).toBeGreaterThan(1000);
    expect(average).toBeLessThan(5000);
  });

  it('блюдо с неподтверждённой ценностью помечает рацион как приближённый', () => {
    const recipeNutrition = computeRecipeNutrition({ recipe: rSpice, servings: 2, lookups });
    expect(recipeNutrition.exact).toBe(false);
    expect(recipeNutrition.unknownShare).toBe(0.143);

    const plan = buildPlan(planInput({ daysCount: 1, recipes: [rPorridge, rSpice] }));
    expect(plan.nutrition?.exact).toBe(false);
    // Взвешивание по калорийности: 2 блюда по 600 ккал с долей неизвестного 0.143
    // и каша 1040 ккал без неизвестных ингредиентов.
    expect(plan.nutrition?.unknownShare).toBe(0.077);
    expect(plan.decisionLog.some((item) => item.meta?.approximateNutrition === true)).toBe(true);
  });

  it('запрет персональных норм не даёт числовых ориентиров, но рацион сохраняется', () => {
    const blocked = nutritionTarget({ allowed: false, kcalTarget: null, blockedReasons: ['Возраст младше 18 лет'] });
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet, target: blocked }));
    expect(plan.nutrition).toBeNull();
    expect(plan.meals.length).toBe(21);
    expect(plan.warnings.some((warning) => warning.includes('не рассчитаны'))).toBe(true);
    expect(planDailyAverageKcal(plan)).toBeNull();
  });

  it('отсутствие цели не ломает среднее по калориям', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet, target: null }));
    expect(plan.nutrition).toBeNull();
    expect(planDailyAverageKcal(plan)).toBeNull();
  });
});

describe('вспомогательные функции плана', () => {
  it('mealMinutes суммирует готовку и подготовку', () => {
    expect(mealMinutes(rPorridge)).toBe(30);
    expect(mealMinutes(rSalad)).toBe(30);
  });

  it('planDailyAverageKcal возвращает 0 для пустого рациона и null без числовых норм', () => {
    const empty = buildPlan(planInput({ recipes: [] }));
    expect(planDailyAverageKcal(empty)).toBe(0);

    const blocked = buildPlan(planInput({ recipes: [], target: nutritionTarget({ allowed: false, kcalTarget: null }) }));
    expect(planDailyAverageKcal(blocked)).toBeNull();
  });
});

describe('покрытие целевой калорийности', () => {
  // Фикстуры: домохозяйство из 2 человек, цель 2325 ккал на человека → 4650 ккал/сут.
  // План из трёх блюд за день: каша 1040 + курица с рисом 995 + салат 330 = 2365 ккал.
  it('energyCoverage — отношение плановой энергии к цели на домохозяйство', () => {
    const plan = buildPlan(planInput({ daysCount: 1, recipes: smallSet }));
    expect(plan.energyCoverage).toBe(0.51);
    expect(plan.energyCoverage).toBe(Math.round((2365 / (2325 * 2)) * 100) / 100);
    expect(plan.perPersonPerDay?.kcal).toBe(1183);
  });

  it('Aggregate-питание плана выражено на день: servings = количество дней', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet }));
    const totalKcal = plan.nutrition?.total.kcal ?? 0;
    expect(plan.nutrition?.servings).toBe(7);
    expect(plan.nutrition?.perServing.kcal).toBe(Math.round(totalKcal / 7));
  });

  it('низкое покрытие даёт честное предупреждение и запись решения', () => {
    const plan = buildPlan(planInput({ daysCount: 1, recipes: smallSet }));
    const coverageWarning = plan.warnings.find((warning) => warning.includes('целевой калорийности'));
    expect(coverageWarning).toBeDefined();
    expect(coverageWarning).toContain('План покрывает 51%');
    expect(coverageWarning).toContain('2365 ккал в сутки на домохозяйство из 2 человек');
    expect(coverageWarning).toContain('4650 ккал');
    const record = plan.decisionLog.find((item) => item.code === 'ENERGY_COVERAGE');
    expect(record?.subjectType).toBe('plan');
    expect(record?.meta).toMatchObject({ energyCoverage: 0.51, plannedDailyKcal: 2365, targetDailyKcal: 4650 });
  });

  it('недостаток энергии по слоту получает рекомендацию с конкретным числом порций', () => {
    const plan = buildPlan(planInput({ daysCount: 1, recipes: smallSet }));
    const advice = plan.warnings.filter((warning) => /увеличьте порции до \d+/.test(warning));
    // Ужин (салат 330 ккал) и обед (995 ккал) заметно ниже своих долей нормы.
    expect(advice.length).toBeGreaterThanOrEqual(2);
    expect(advice.every((warning) => warning.includes('% цели'))).toBe(true);
  });

  it('рекомендация по порциям не превышает валидный лимит 12', () => {
    const plan = buildPlan(planInput({ daysCount: 1, recipes: smallSet, target: nutritionTarget({ kcalTarget: 5000 }) }));
    const advice = plan.warnings.filter((warning) => /увеличьте порции до (\d+)/.test(warning));
    expect(advice.length).toBeGreaterThan(0);
    const suggested = advice.map((warning) => Number(/увеличьте порции до (\d+)/.exec(warning)?.[1] ?? 0));
    expect(Math.max(...suggested)).toBe(12);
    expect(suggested.every((value) => value >= 2 && value <= 12)).toBe(true);
  });

  it('покрытие в допустимом диапазоне не добавляет предупреждения о калорийности', () => {
    const plan = buildPlan(planInput({ daysCount: 1, recipes: smallSet, target: nutritionTarget({ kcalTarget: 1180 }) }));
    expect(plan.energyCoverage).toBe(1);
    expect(plan.warnings.some((warning) => warning.includes('целевой калорийности'))).toBe(false);
    expect(plan.decisionLog.some((item) => item.code === 'ENERGY_COVERAGE')).toBe(false);
    // Перекос по слотам (ужин 330 ккал вместо доли нормы 826 ккал) остаётся видимым.
    expect(plan.warnings.some((warning) => warning.includes('% цели'))).toBe(true);
  });

  it('при запрете персонального расчёта покрытие не рассчитывается', () => {
    const blocked = nutritionTarget({ allowed: false, kcalTarget: null, blockedReasons: ['Возраст младше 18 лет'] });
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet, target: blocked }));
    expect(plan.energyCoverage ?? null).toBeNull();
    expect(plan.perPersonPerDay ?? null).toBeNull();
    expect(plan.warnings.some((warning) => warning.includes('целевой калорийности'))).toBe(false);
  });

  it('без цели покрытие тоже null, порции остаются по размеру домохозяйства', () => {
    const plan = buildPlan(planInput({ daysCount: 7, recipes: weekSet, target: null }));
    expect(plan.energyCoverage ?? null).toBeNull();
    expect(plan.meals.every((meal) => meal.servings === 2)).toBe(true);
  });
});
