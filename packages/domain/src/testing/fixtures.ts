/**
 * Фабрики тестовых данных для доменных тестов.
 *
 * Назначение: в тестах должны читаться предметные ожидания (граммы, копейки,
 * причины отказов), а не длинные литералы объектов. Значения по умолчанию
 * нейтральные и не зависят от сети или базы данных.
 */

import type {
  IngredientView,
  NutritionPerBase,
  NutritionTarget,
  ProductCandidate,
  ProfileSnapshot,
  RecipeIngredientView,
  RecipeView,
  StoreTerms,
  UnitView,
  UserContext,
} from '../types.js';

export const NOW = new Date('2026-03-10T12:00:00.000Z');

export const RETAILER_NAMES: Record<string, string> = {
  magnit: 'Магнит',
  yarche: 'Ярче',
  pyaterochka: 'Пятёрочка',
  samokat: 'Самокат',
};

export const ALL_RETAILER_CODES = Object.keys(RETAILER_NAMES);

export function unitView(id: string, over: Partial<UnitView> = {}): UnitView {
  return {
    id,
    code: id.toUpperCase(),
    nameRu: id,
    kind: 'MASS',
    gramsEquivalent: 1,
    mlEquivalent: null,
    ...over,
  };
}

export function nutritionPerBase(over: Partial<NutritionPerBase> = {}): NutritionPerBase {
  return {
    perBase: 100,
    kcal: 0,
    proteinG: 0,
    fatG: 0,
    carbsG: 0,
    fiberG: null,
    sugarG: null,
    saturatedFatG: null,
    saltG: null,
    confidence: 'ESTIMATED',
    sourceName: 'test-fixture',
    ...over,
  };
}

export function ingredientView(id: string, nameRu: string, over: Partial<IngredientView> = {}): IngredientView {
  return {
    id,
    code: id,
    nameRu,
    category: 'Прочее',
    storageClass: 'OTHER',
    defaultUnitId: 'g',
    nutritionKnown: true,
    compositionKnown: true,
    nutrition: nutritionPerBase(),
    allergenCodes: [],
    traceAllergenCodes: [],
    ...over,
  };
}

export function recipeIngredient(
  recipeId: string,
  ingredientId: string,
  unitId: string,
  quantity: number,
  over: Partial<RecipeIngredientView> = {},
): RecipeIngredientView {
  return {
    id: `${recipeId}-${ingredientId}`,
    recipeId,
    ingredientId,
    unitId,
    quantity,
    position: 1,
    isOptional: false,
    isMain: false,
    note: null,
    substituteGroup: null,
    ...over,
  };
}

export function recipeView(id: string, over: Partial<RecipeView> = {}): RecipeView {
  return {
    id,
    slug: id,
    titleRu: `Рецепт ${id}`,
    descriptionRu: 'Тестовое описание рецепта',
    category: 'MAIN',
    cuisine: 'HOME',
    servingsDefault: 4,
    cookMinutes: 20,
    prepMinutes: 10,
    difficulty: 'EASY',
    isVegetarian: false,
    isVegan: false,
    nutritionKnown: true,
    imageKey: null,
    tags: [],
    equipmentCodes: [],
    ingredients: [],
    steps: [{ position: 1, textRu: 'Приготовить блюдо', minutes: 20 }],
    ...over,
  };
}

export function profileSnapshot(over: Partial<ProfileSnapshot> = {}): ProfileSnapshot {
  return {
    birthDate: new Date('1991-03-10T00:00:00.000Z'),
    ageYears: 35,
    sex: 'MALE',
    heightCm: 180,
    weightKg: 80,
    activityLevel: 'LIGHT',
    jobActivity: 'SEDENTARY',
    trainingPerWeek: 0,
    trainingIntensity: 'LOW',
    isPregnantOrLactating: false,
    hasChronicDisease: false,
    hasEatingDisorderHistory: false,
    ...over,
  };
}

export function userContext(over: Partial<UserContext> = {}): UserContext {
  return {
    userId: 'user-test',
    allergens: [],
    restrictionCodes: [],
    personalExclusions: [],
    favouriteIngredientIds: [],
    dislikedIngredientIds: [],
    dislikedCategories: [],
    excludedRecipeIds: [],
    favouriteRecipeIds: [],
    goals: ['BALANCED'],
    cuisines: [],
    spiceLevel: 3,
    varietyLevel: 3,
    maxCookMinutesPerMeal: 60,
    maxCookMinutesPerDay: 180,
    complexityAllowance: ['EASY', 'MEDIUM', 'HARD'],
    maxRepeatSameRecipePerWeek: 2,
    householdSize: 2,
    mealsPerDay: 3,
    useBreakfast: true,
    useLunch: true,
    useDinner: true,
    useSnacks: true,
    batchCooking: false,
    weeklyBudgetKopecks: 600_000,
    budgetPerPerson: false,
    allowMultiStore: true,
    includeDeliveryInBudget: true,
    preferredRetailerCodes: [],
    retailerCodes: ALL_RETAILER_CODES,
    equipmentCodes: [],
    pantry: [],
    profile: profileSnapshot(),
    ...over,
  };
}

export function storeTerms(retailerCode: string, over: Partial<StoreTerms> = {}): StoreTerms {
  return {
    retailerId: `ret-${retailerCode}`,
    retailerCode,
    retailerNameRu: RETAILER_NAMES[retailerCode] ?? retailerCode,
    deliveryAvailable: false,
    deliveryFeeKopecks: null,
    minOrderKopecks: null,
    ...over,
  };
}

export function productCandidate(
  over: Partial<ProductCandidate> & { productId: string; ingredientId: string; retailerCode: string },
): ProductCandidate {
  const { productId, ingredientId, retailerCode, ...rest } = over;
  return {
    productId,
    ingredientId,
    retailerId: `ret-${retailerCode}`,
    retailerCode,
    retailerNameRu: RETAILER_NAMES[retailerCode] ?? retailerCode,
    storeId: null,
    titleRu: `Товар ${productId}`,
    brand: null,
    category: 'Прочее',
    unitId: 'g',
    packageQuantity: 1,
    packageGrams: 500,
    packageMl: null,
    priceKopecks: 10_000,
    oldPriceKopecks: null,
    discountPercent: null,
    promoNote: null,
    sourceType: 'DEMO',
    sourceName: 'test-fixture',
    priceFetchedAt: NOW,
    staleAfterHours: 48,
    availability: 'IN_STOCK',
    availabilityConfirmed: true,
    availabilityCheckedAt: NOW,
    allergenCodes: [],
    allergensKnown: true,
    compositionKnown: true,
    nutritionKnown: false,
    nutrition: null,
    matchScore: 1,
    ...rest,
  };
}

/** Разрешённая цель по умолчанию: мужчина 35/180/80, LIGHT, сидячая работа. */
export function nutritionTarget(over: Partial<NutritionTarget> = {}): NutritionTarget {
  return {
    allowed: true,
    blockedReasons: [],
    notices: ['Оценка приблизительна и не является медицинской рекомендацией.'],
    basis: ['тестовый fixture'],
    bmrKcal: 1755,
    tdeeKcal: 2325,
    kcalTarget: 2325,
    activityFactor: 1.325,
    macros: { proteinG: 145, fatG: 78, carbsG: 262, proteinPct: 25, fatPct: 30, carbsPct: 45 },
    approximate: true,
    formulaName: 'MIFFLIN_ST_JEOR',
    ...over,
  };
}

export function mapById<T extends { id: string }>(items: readonly T[]): Map<string, T> {
  return new Map(items.map((item) => [item.id, item]));
}

export function findRejected(
  rejected: { recipe: RecipeView; reasonCode: string; detail: string }[],
  recipeId: string,
): { recipe: RecipeView; reasonCode: string; detail: string } | undefined {
  return rejected.find((entry) => entry.recipe.id === recipeId);
}
