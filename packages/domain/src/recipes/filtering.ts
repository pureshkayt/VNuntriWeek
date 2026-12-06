/**
 * Жёсткие фильтры подбора рецептов.
 *
 * Правило безопасности №1: отсутствие данных о составе никогда не трактуется
 * как «безопасно». Если у пользователя есть аллергия, а состав продукта или
 * ингредиента неизвестен — такой рецепт отклоняется с явной причиной.
 *
 * Ограничения пользователя (RESTRICTION) отображаются либо на флаги рецепта
 * (вегетарианство/веганство), либо на реестр аллергенов (глютен, лактоза…).
 * Отображение централизовано ниже и документировано в INTEGRATIONS.md.
 */

import type { MealType, RecipeCategory } from '@nutriweek/shared';
import type { IngredientView, RecipeFilterResult, RecipeView, UserContext } from '../types.js';

/** Категории рецепта → слоты приёма пищи, в которых блюдо можно поставить. */
export const MEAL_SLOTS_BY_CATEGORY: Record<RecipeCategory, MealType[]> = {
  BREAKFAST: ['BREAKFAST'],
  SOUP: ['LUNCH'],
  SALAD: ['LUNCH', 'DINNER'],
  MAIN: ['LUNCH', 'DINNER'],
  SIDE: ['LUNCH', 'DINNER'],
  SNACK: ['SNACK'],
  DESSERT: ['SNACK'],
  // Соусы и напитки — не самостоятельные блюда в планировщике.
  SAUCE: [],
  DRINK: [],
};

/** Отображение кода ограничения на обязательные флаги рецепта. */
const RESTRICTION_RECIPE_FLAGS: Record<string, 'isVegetarian' | 'isVegan'> = {
  vegetarian: 'isVegetarian',
  vegan: 'isVegan',
  VEGETARIAN: 'isVegetarian',
  VEGAN: 'isVegan',
};

/** Отображение кода ограничения на коды аллергенов из реестра. */
export const RESTRICTION_ALLERGEN_CODES: Record<string, string[]> = {
  gluten_free: ['gluten_wheat', 'gluten'],
  lactose_free: ['milk_lactose', 'milk', 'lactose'],
  nut_free: ['tree_nuts', 'peanut', 'nuts'],
  NO_GLUTEN: ['gluten'],
  NO_LACTOSE: ['lactose'],
  NO_NUTS: ['nuts'],
  NO_PEANUTS: ['peanut', 'nuts'],
  NO_FISH: ['fish'],
  NO_SEAFOOD: ['fish', 'shellfish'],
  NO_EGG: ['egg'],
  NO_HONEY: ['honey'],
  NO_SOY: ['soy'],
};

export interface RecipeSafetyInfo {
  /** Подтверждённые аллергены (по ингредиентам с известным составом). */
  confirmed: string[];
  /** Следовое присутствие (возможное). */
  trace: string[];
  /** Ингредиенты, состав которых не подтверждён. */
  unknownComposition: string[];
}

export function recipeSafetyInfo(
  recipe: RecipeView,
  ingredientsById: ReadonlyMap<string, IngredientView>,
): RecipeSafetyInfo {
  const confirmed = new Set<string>();
  const trace = new Set<string>();
  const unknownComposition: string[] = [];

  for (const ri of recipe.ingredients) {
    const ingredient = ingredientsById.get(ri.ingredientId);
    if (!ingredient) {
      unknownComposition.push(ri.ingredientId);
      continue;
    }
    if (!ingredient.compositionKnown) {
      unknownComposition.push(ingredient.id);
      continue;
    }
    for (const a of ingredient.allergenCodes) confirmed.add(a);
    for (const a of ingredient.traceAllergenCodes) trace.add(a);
  }

  return {
    confirmed: [...confirmed].sort(),
    trace: [...trace].sort(),
    unknownComposition,
  };
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').trim();
}

export function buildBlockedAllergenCodes(user: UserContext): string[] {
  const codes = new Set<string>();
  for (const a of user.allergens) codes.add(a.code);
  for (const code of user.restrictionCodes) {
    for (const allergenCode of RESTRICTION_ALLERGEN_CODES[code] ?? []) codes.add(allergenCode);
  }
  return [...codes].sort();
}

/**
 * Отбирает рецепты, которые можно безопасно показать и поставить в рацион.
 * Каждый отказ возвращается с причиной — чтобы интерфейс объяснял, а не молчал.
 */
export function filterRecipes(
  recipes: readonly RecipeView[],
  ingredientsById: ReadonlyMap<string, IngredientView>,
  user: UserContext,
): RecipeFilterResult {
  const blockedAllergenCodes = buildBlockedAllergenCodes(user);

  const accepted: RecipeView[] = [];
  const rejected: RecipeFilterResult['rejected'] = [];

  const dislikedIds = new Set(user.dislikedIngredientIds);
  const dislikedCategories = new Set(user.dislikedCategories.map(normalizeText));
  const exclusions = user.personalExclusions.map(normalizeText).filter((v) => v.length > 0);
  const excludedRecipes = new Set(user.excludedRecipeIds);
  const allowedComplexity = new Set(user.complexityAllowance);
  const userEquipment = new Set(user.equipmentCodes);
  const hasEquipmentData = user.equipmentCodes.length > 0;

  for (const recipe of recipes) {
    const slots = MEAL_SLOTS_BY_CATEGORY[recipe.category];
    if (slots.length === 0) {
      rejected.push({ recipe, reasonCode: 'EXCLUDED_BY_USER', detail: 'Категория не используется как самостоятельное блюдо' });
      continue;
    }

    if (excludedRecipes.has(recipe.id)) {
      rejected.push({ recipe, reasonCode: 'EXCLUDED_BY_USER', detail: 'Пользователь исключил этот рецепт' });
      continue;
    }

    // Ограничения по флагу рецепта.
    let restrictionReject: string | null = null;
    for (const code of user.restrictionCodes) {
      const flag = RESTRICTION_RECIPE_FLAGS[code];
      if (!flag) continue;
      if (!recipe[flag]) {
        restrictionReject = code;
        break;
      }
    }
    if (restrictionReject) {
      rejected.push({
        recipe,
        reasonCode: 'RESTRICTION',
        detail: `Не подходит под ограничение ${restrictionReject}`,
      });
      continue;
    }

    // Неприятные продукты и личные исключения.
    const dislikedHit = recipe.ingredients.find((ri) => dislikedIds.has(ri.ingredientId));
    if (dislikedHit) {
      const name = ingredientsById.get(dislikedHit.ingredientId)?.nameRu ?? dislikedHit.ingredientId;
      rejected.push({ recipe, reasonCode: 'DISLIKED', detail: `Исключён продукт: ${name}` });
      continue;
    }

    let categoryHit: string | null = null;
    let nameHit: string | null = null;
    for (const ri of recipe.ingredients) {
      const ingredient = ingredientsById.get(ri.ingredientId);
      if (!ingredient) continue;
      if ((user.restrictionCodes.includes('no_pork') && /^(pork|gelatin)/.test(ingredient.code))
        || (user.restrictionCodes.includes('no_beef') && /^(beef|broth_beef|gelatin)/.test(ingredient.code))) {
        nameHit = ingredient.nameRu;
        break;
      }
      if (dislikedCategories.has(normalizeText(ingredient.category))) {
        categoryHit = ingredient.category;
        break;
      }
      const name = normalizeText(ingredient.nameRu);
      for (const exclusion of exclusions) {
        if (name.includes(exclusion) || exclusion.includes(name)) {
          nameHit = ingredient.nameRu;
          break;
        }
      }
      if (nameHit) break;
    }
    if (categoryHit) {
      rejected.push({ recipe, reasonCode: 'DISLIKED', detail: `Исключена категория продуктов: ${categoryHit}` });
      continue;
    }
    if (nameHit) {
      rejected.push({ recipe, reasonCode: 'DISLIKED', detail: `Исключено по вашему списку: ${nameHit}` });
      continue;
    }

    // Аллергены и неизвестный состав.
    const safety = recipeSafetyInfo(recipe, ingredientsById);
    const blockedSet = new Set(blockedAllergenCodes);
    const blockedByIngredientCode: string[] = [];
    for (const ri of recipe.ingredients) {
      const ingredient = ingredientsById.get(ri.ingredientId);
      if (!ingredient) continue;
      for (const code of ingredient.allergenCodes) {
        if (blockedSet.has(code)) blockedByIngredientCode.push(code);
      }
      for (const code of ingredient.traceAllergenCodes) {
        if (blockedSet.has(code)) blockedByIngredientCode.push(`следовое:${code}`);
      }
    }
    const uniqueBlocked = [...new Set(blockedByIngredientCode)];
    if (uniqueBlocked.length > 0) {
      rejected.push({
        recipe,
        reasonCode: 'ALLERGEN',
        detail: `Содержит запрещённый компонент: ${uniqueBlocked.join(', ')}`,
      });
      continue;
    }

    if (blockedSet.size > 0 && safety.unknownComposition.length > 0) {
      rejected.push({
        recipe,
        reasonCode: 'UNKNOWN_ALLERGENS',
        detail: `Состав части ингредиентов не подтверждён (${safety.unknownComposition.length}), а у вас есть ограничения — рецепт не предлагается`,
      });
      continue;
    }

    // Сложность и время готовки.
    if (!allowedComplexity.has(recipe.difficulty)) {
      rejected.push({
        recipe,
        reasonCode: 'DIFFICULTY',
        detail: `Сложность ${recipe.difficulty} не выбрана в настройках`,
      });
      continue;
    }

    const totalMinutes = recipe.cookMinutes + recipe.prepMinutes;
    if (totalMinutes > user.maxCookMinutesPerMeal) {
      rejected.push({
        recipe,
        reasonCode: 'COOK_TIME',
        detail: `${totalMinutes} мин больше лимита ${user.maxCookMinutesPerMeal} мин на приём пищи`,
      });
      continue;
    }

    // Оборудование: при отсутствии данных ограничение не применяется.
    if (hasEquipmentData) {
      const missing = recipe.equipmentCodes.filter((code) => !userEquipment.has(code));
      if (missing.length > 0) {
        rejected.push({ recipe, reasonCode: 'EQUIPMENT', detail: `Нет оборудования: ${missing.join(', ')}` });
        continue;
      }
    }

    accepted.push(recipe);
  }

  return { accepted, rejected };
}
