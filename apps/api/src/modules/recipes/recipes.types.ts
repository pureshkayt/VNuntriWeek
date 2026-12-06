import type { Difficulty, RecipeCategory } from '@nutriweek/shared';

/**
 * Ответы модуля recipes. Plain-объекты (не классы): Nest отдаёт их как есть,
 * тесты сравнивают структуру без сериализации.
 */

export interface NutritionPerServingDto {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

/** Строка поиска рецептов. */
export interface RecipeListItemDto {
  id: string;
  slug: string;
  titleRu: string;
  descriptionRu: string;
  category: RecipeCategory;
  cuisine: string;
  servingsDefault: number;
  cookMinutes: number;
  prepMinutes: number;
  difficulty: Difficulty;
  isVegetarian: boolean;
  isVegan: boolean;
  tags: string[];
  imageKey: string | null;
  nutritionPerServing: NutritionPerServingDto;
  /** true, если КБЖУ посчитаны из подтверждённых данных ингредиентов. */
  nutritionExact: boolean;
  /** Доля массы рецептурных ингредиентов без подтверждённой ценности (0…1). */
  unknownShare: number;
  /** null — пользователь не авторизован: персональную безопасность не вычисляем. */
  safeForUser: boolean | null;
  unsafeReasons: string[];
}

export interface RecipeSearchResultDto {
  items: RecipeListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface RecipeIngredientDto {
  nutritionSource: string | null;
  id: string;
  ingredientId: string;
  nameRu: string;
  quantity: number;
  unit: string;
  isOptional: boolean;
  isMain: boolean;
  note: string | null;
}

export interface RecipeStepDto {
  position: number;
  textRu: string;
  minutes: number | null;
}

/** Персональная безопасность блюда. Для анонима safeForUser = null и requiresAuth = true. */
export interface RecipeSafetyDto {
  safeForUser: boolean | null;
  unsafeReasons: string[];
  requiresAuth: boolean;
}

export interface RecipeDetailDto {
  original: { url: string; title: string; servingSize: string; kcal: number; proteinG: number; fatG: number; carbsG: number } | null;
  id: string;
  slug: string;
  titleRu: string;
  descriptionRu: string;
  category: RecipeCategory;
  cuisine: string;
  servingsDefault: number;
  cookMinutes: number;
  prepMinutes: number;
  difficulty: Difficulty;
  isVegetarian: boolean;
  isVegan: boolean;
  tags: string[];
  imageKey: string | null;
  nutritionPerServing: NutritionPerServingDto;
  nutritionExact: boolean;
  unknownShare: number;
  ingredients: RecipeIngredientDto[];
  steps: RecipeStepDto[];
  equipmentCodes: string[];
  safety: RecipeSafetyDto;
}

export interface FavouriteRecipeDto extends RecipeListItemDto {
  isFavourite: true;
  isExcluded: boolean;
}

/** Разрешённая замена ингредиента (справочник RecipeSubstitution). */
export interface RecipeSubstituteDto {
  id: string;
  recipeIngredientId: string;
  ingredientId: string;
  ingredientCode: string;
  nameRu: string;
  /** Пересчёт исходного количества в граммы (null — пересчёт неизвестен). */
  ratioToGrams: number | null;
  note: string | null;
}

export interface RecipeSubstitutionsDto {
  recipeId: string;
  slug: string;
  items: {
    recipeIngredientId: string;
    ingredientId: string;
    quantity: number;
    substitutes: RecipeSubstituteDto[];
  }[];
}
