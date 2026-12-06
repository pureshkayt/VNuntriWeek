import { describe, expect, it } from 'vitest';

import { findRejected, ingredientView, mapById, recipeIngredient, recipeView, userContext } from '../testing/fixtures.js';
import {
  MEAL_SLOTS_BY_CATEGORY,
  buildBlockedAllergenCodes,
  filterRecipes,
  recipeSafetyInfo,
} from './filtering.js';

const ingredients = mapById([
  ingredientView('chicken', 'Курица', { category: 'Мясо', storageClass: 'MEAT_FISH' }),
  ingredientView('rice', 'Рис', { category: 'Крупы', storageClass: 'DRY_GOODS' }),
  ingredientView('milk', 'Молоко', { category: 'Молочные продукты', storageClass: 'DAIRY', allergenCodes: ['lactose'] }),
  ingredientView('bread', 'Хлеб ржаной', { category: 'Хлеб', storageClass: 'DRY_GOODS', allergenCodes: ['gluten'] }),
  ingredientView('sauce-unknown', 'Соус домашний', { category: 'Соусы', compositionKnown: false }),
  ingredientView('muesli', 'Мюсли', { category: 'Сухие завтраки', traceAllergenCodes: ['nuts'] }),
  ingredientView('honey', 'Мёд', { category: 'Прочее', allergenCodes: ['honey'] }),
]);

const rChicken = recipeView('r-chicken', {
  titleRu: 'Курица с рисом',
  ingredients: [
    recipeIngredient('r-chicken', 'chicken', 'g', 500, { position: 1, isMain: true }),
    recipeIngredient('r-chicken', 'rice', 'g', 200, { position: 2 }),
  ],
});
const rCottage = recipeView('r-cottage', {
  titleRu: 'Творожная запеканка',
  isVegetarian: true,
  ingredients: [
    recipeIngredient('r-cottage', 'milk', 'ml', 400, { position: 1, isMain: true }),
    recipeIngredient('r-cottage', 'sauce-unknown', 'g', 50, { position: 2, isOptional: true }),
  ],
});
const rBread = recipeView('r-bread', {
  titleRu: 'Сандвич',
  category: 'SIDE',
  ingredients: [recipeIngredient('r-bread', 'bread', 'g', 300, { position: 1, isMain: true })],
});
const rVegan = recipeView('r-vegan', {
  titleRu: 'Овощной салат',
  category: 'SALAD',
  isVegetarian: true,
  isVegan: true,
  ingredients: [recipeIngredient('r-vegan', 'rice', 'g', 200, { position: 1, isMain: true })],
});
const rDessert = recipeView('r-dessert', {
  titleRu: 'Медовый торт',
  category: 'DESSERT',
  ingredients: [recipeIngredient('r-dessert', 'honey', 'g', 20, { position: 1 })],
});
const rSlow = recipeView('r-slow', {
  titleRu: 'Холодец',
  cookMinutes: 50,
  prepMinutes: 40,
  ingredients: [recipeIngredient('r-slow', 'chicken', 'g', 700, { position: 1, isMain: true })],
});
const rHard = recipeView('r-hard', {
  titleRu: 'Томлёное мясо',
  difficulty: 'HARD',
  ingredients: [recipeIngredient('r-hard', 'chicken', 'g', 800, { position: 1, isMain: true })],
});
const rGrill = recipeView('r-grill', {
  titleRu: 'Шашлык',
  equipmentCodes: ['grill'],
  ingredients: [recipeIngredient('r-grill', 'chicken', 'g', 600, { position: 1, isMain: true })],
});
const rMuesli = recipeView('r-muesli', {
  titleRu: 'Мюсли с йогуртом',
  category: 'SNACK',
  ingredients: [recipeIngredient('r-muesli', 'muesli', 'g', 100, { position: 1, isMain: true })],
});

const rSauce = recipeView('r-sauce', {
  titleRu: 'Соус к мясу',
  category: 'SAUCE',
  ingredients: [recipeIngredient('r-sauce', 'honey', 'g', 20, { position: 1 })],
});

const allRecipes = [rChicken, rCottage, rBread, rVegan, rDessert, rSauce, rSlow, rHard, rGrill, rMuesli];

function acceptedIds(user = userContext()): string[] {
  return filterRecipes(allRecipes, ingredients, user).accepted.map((recipe) => recipe.id);
}

describe('слоты приёмов пищи по категориям', () => {
  it('соусы и напитки не ставятся как самостоятельные блюда', () => {
    expect(MEAL_SLOTS_BY_CATEGORY.SAUCE).toEqual([]);
    expect(MEAL_SLOTS_BY_CATEGORY.DRINK).toEqual([]);
  });

  it('салат подходит и на обед, и на ужин', () => {
    expect(MEAL_SLOTS_BY_CATEGORY.SALAD).toEqual(['LUNCH', 'DINNER']);
    expect(MEAL_SLOTS_BY_CATEGORY.BREAKFAST).toEqual(['BREAKFAST']);
    expect(MEAL_SLOTS_BY_CATEGORY.DESSERT).toEqual(['SNACK']);
  });
});

describe('сбор заблокированных аллергенов', () => {
  it('аллергии и ограничения объединяются в один список', () => {
    const codes = buildBlockedAllergenCodes(
      userContext({
        allergens: [{ allergenId: 'a1', code: 'nuts', nameRu: 'Орехи', severity: 'SEVERE' }],
        restrictionCodes: ['NO_GLUTEN', 'NO_SEAFOOD'],
      }),
    );
    expect(codes).toEqual(['fish', 'gluten', 'nuts', 'shellfish']);
  });

  it('без ограничений список пуст', () => {
    expect(buildBlockedAllergenCodes(userContext())).toEqual([]);
  });
  it('коды из справочника приложения блокируют аллергены реального каталога', () => {
    expect(buildBlockedAllergenCodes(userContext({restrictionCodes:['gluten_free','nut_free','lactose_free']})))
      .toEqual(expect.arrayContaining(['gluten_wheat','milk_lactose','peanut','tree_nuts']));
  });
});

describe('информация о безопасности рецепта', () => {
  it('подтверждённые аллергены и продукты с неподтверждённым составом разделены', () => {
    const info = recipeSafetyInfo(rCottage, ingredients);
    expect(info.confirmed).toEqual(['lactose']);
    expect(info.unknownComposition).toEqual(['sauce-unknown']);
    expect(info.trace).toEqual([]);
  });

  it('следовые аллергены не смешиваются с подтверждёнными', () => {
    const info = recipeSafetyInfo(rMuesli, ingredients);
    expect(info.confirmed).toEqual([]);
    expect(info.trace).toEqual(['nuts']);
  });
});

describe('жёсткие фильтры подбора рецептов', () => {
  it('базовый профиль принимает подходящие блюда', () => {
    const accepted = acceptedIds();
    expect(accepted).toContain('r-chicken');
    expect(accepted).toContain('r-cottage');
    expect(accepted).toContain('r-bread');
    expect(accepted).toContain('r-vegan');
    expect(accepted).toContain('r-muesli');
    expect(accepted).toContain('r-grill');
  });

  it('соус не является самостоятельным блюдом, десерт остаётся перекусом', () => {
    const { rejected } = filterRecipes(allRecipes, ingredients, userContext());
    expect(findRejected(rejected, 'r-sauce')?.reasonCode).toBe('EXCLUDED_BY_USER');
    expect(findRejected(rejected, 'r-dessert')).toBeUndefined();
    expect(acceptedIds()).toContain('r-dessert');
  });

  it('долгая готовка отклоняется с объяснением лимита', () => {
    const { rejected } = filterRecipes(allRecipes, ingredients, userContext());
    const rejection = findRejected(rejected, 'r-slow');
    expect(rejection?.reasonCode).toBe('COOK_TIME');
    expect(rejection?.detail).toContain('90 мин');
  });

  it('сложность вне выбранной отклоняется', () => {
    const { rejected } = filterRecipes(allRecipes, ingredients, userContext({ complexityAllowance: ['EASY', 'MEDIUM'] }));
    expect(findRejected(rejected, 'r-hard')?.reasonCode).toBe('DIFFICULTY');
  });

  it('вегетарианство исключает мясные блюда', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ restrictionCodes: ['VEGETARIAN'] }));
    const rejection = findRejected(result.rejected, 'r-chicken');
    expect(rejection?.reasonCode).toBe('RESTRICTION');
    expect(rejection?.detail).toContain('VEGETARIAN');
    expect(result.accepted.map((recipe) => recipe.id)).toContain('r-vegan');
    expect(result.accepted.map((recipe) => recipe.id)).toContain('r-cottage');
  });

  it('веганство строже вегетарианства', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ restrictionCodes: ['VEGAN'] }));
    expect(findRejected(result.rejected, 'r-cottage')?.reasonCode).toBe('RESTRICTION');
    expect(result.accepted.map((recipe) => recipe.id)).toContain('r-vegan');
  });

  it('аллергия на лактозу исключает блюдо с молоком', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({
      allergens: [{ allergenId: 'a2', code: 'lactose', nameRu: 'Молочный белок', severity: 'MODERATE' }],
    }));
    const rejection = findRejected(result.rejected, 'r-cottage');
    expect(rejection?.reasonCode).toBe('ALLERGEN');
    expect(rejection?.detail).toContain('lactose');
  });

  it('ограничение без лактозы работает как ограничение по аллергену', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ restrictionCodes: ['NO_LACTOSE'] }));
    expect(findRejected(result.rejected, 'r-cottage')?.reasonCode).toBe('ALLERGEN');
  });

  it('следовое присутствие аллергена тоже блокирует блюдо', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({
      allergens: [{ allergenId: 'a3', code: 'nuts', nameRu: 'Орехи', severity: 'SEVERE' }],
    }));
    const rejection = findRejected(result.rejected, 'r-muesli');
    expect(rejection?.reasonCode).toBe('ALLERGEN');
    expect(rejection?.detail).toContain('следовое:nuts');
  });

  it('неизвестный состав при аллергии не трактуется как безопасный', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({
      allergens: [{ allergenId: 'a4', code: 'nuts', nameRu: 'Орехи', severity: 'SEVERE' }],
    }));
    const rejection = findRejected(result.rejected, 'r-cottage');
    expect(rejection?.reasonCode).toBe('UNKNOWN_ALLERGENS');
    expect(rejection?.detail).toContain('не подтверждён');
  });

  it('без ограничений рецепт с неизвестным составом остаётся доступен', () => {
    expect(acceptedIds()).toContain('r-cottage');
  });

  it('нелюбимый продукт исключает блюдо по названию', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ dislikedIngredientIds: ['milk'] }));
    const rejection = findRejected(result.rejected, 'r-cottage');
    expect(rejection?.reasonCode).toBe('DISLIKED');
    expect(rejection?.detail).toContain('Молоко');
  });

  it('нелюбимая категория работает без учёта регистра', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ dislikedCategories: ['хлеб'] }));
    const rejection = findRejected(result.rejected, 'r-bread');
    expect(rejection?.reasonCode).toBe('DISLIKED');
    expect(rejection?.detail).toContain('Хлеб');
  });

  it('личное исключение по части названия срабатывает', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ personalExclusions: ['куриц'] }));
    const rejection = findRejected(result.rejected, 'r-chicken');
    expect(rejection?.reasonCode).toBe('DISLIKED');
    expect(rejection?.detail).toContain('Курица');
  });

  it('ё и е считаются эквивалентными при сопоставлении', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ personalExclusions: ['курица'] }));
    expect(findRejected(result.rejected, 'r-chicken')?.reasonCode).toBe('DISLIKED');
  });

  it('исключённый пользователем рецепт не возвращается', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ excludedRecipeIds: ['r-chicken'] }));
    expect(findRejected(result.rejected, 'r-chicken')?.reasonCode).toBe('EXCLUDED_BY_USER');
  });

  it('оборудование учитывается только если пользователь его указал', () => {
    const withoutEquipmentData = filterRecipes(allRecipes, ingredients, userContext());
    expect(withoutEquipmentData.accepted.map((recipe) => recipe.id)).toContain('r-grill');

    const withEquipmentData = filterRecipes(allRecipes, ingredients, userContext({ equipmentCodes: ['pan'] }));
    const rejection = findRejected(withEquipmentData.rejected, 'r-grill');
    expect(rejection?.reasonCode).toBe('EQUIPMENT');
    expect(rejection?.detail).toContain('grill');
  });

  it('отказ всегда сопровождается причиной и объяснением', () => {
    const result = filterRecipes(allRecipes, ingredients, userContext({ restrictionCodes: ['VEGETARIAN'] }));
    for (const rejection of result.rejected) {
      expect(rejection.detail.length).toBeGreaterThan(0);
      expect(rejection.reasonCode).toBeTruthy();
    }
    expect(result.accepted.length + result.rejected.length).toBe(allRecipes.length);
  });
});
