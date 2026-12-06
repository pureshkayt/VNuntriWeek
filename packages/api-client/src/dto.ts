/**
 * DTO ответов NutriWeek API.
 *
 * Типы описывают то, что реально приходит в JSON с `http://localhost:4000/api/v1`.
 * Основание — контроллеры и view-типы `apps/api/src/**` (PlanView, BasketView,
 * ShoppingListView, UserSnapshot, ProfileView, PreferencesView, PantryView),
 * а также схемы ввода `@nutriweek/shared/contracts`.
 *
 * Денежные поля — целые копейки (`Kopecks`). Даты и моменты времени в JSON — ISO-строки,
 * хотя на сервере это `Date`: сервер сериализует их в строку, поэтому клиент видит строку.
 */

import type { Kopecks } from '@nutriweek/shared';

export type { Kopecks };

// ───────────────────────────── Health ─────────────────────────────

export interface HealthDto {
  status: 'ok';
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessDto {
  status: 'ok' | 'degraded';
  database: boolean;
  demoCatalogAllowed: boolean;
  retailerSyncEnabled: boolean;
  timestamp: string;
}

// ───────────────────────────── Auth ─────────────────────────────

/** Пользователь, который `GET /auth/session` возвращает из SessionGuard. */
export interface SessionUserDto {
  id: string;
  email: string;
  displayName: string;
  role: string;
  sessionId: string;
}

/** Пользователь в ответах `POST /auth/register` и `POST /auth/login`. */
export interface AuthUserDto {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone: string;
  locale: string;
  consentVersion: string | null;
  createdAt: string;
}

export interface SessionDto {
  id: string;
  userId: string;
  userAgent: string | null;
  ipHash: string | null;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  current: boolean;
}

export interface CsrfDto {
  csrfToken: string;
}

// ───────────────────────────── Users ─────────────────────────────

export interface SnapshotUserDto {
  id: string;
  email: string;
  displayName: string;
  role: string;
  timezone: string;
  locale: string;
  createdAt: string;
}

export interface ProfileDto {
  birthDate: string;
  ageYears: number;
  sex: string;
  heightCm: number | null;
  weightKg: number | null;
  weightUpdatedAt: string | null;
  activityLevel: string;
  jobActivity: string;
  trainingPerWeek: number;
  trainingIntensity: string;
  isPregnantOrLactating: boolean;
  hasChronicDisease: boolean;
  hasEatingDisorderHistory: boolean;
  medicalNote: string | null;
  updatedAt: string;
}

export interface PreferencesDto {
  goals: string[];
  cuisines: string[];
  spiceLevel: number;
  varietyLevel: number;
  maxCookMinutesPerMeal: number;
  maxCookMinutesPerDay: number;
  complexityAllowance: string[];
  maxRepeatSameRecipePerWeek: number;
  householdSize: number;
  mealsPerDay: number;
  useBreakfast: boolean;
  useLunch: boolean;
  useDinner: boolean;
  useSnacks: boolean;
  batchCooking: boolean;
  weeklyBudgetKopecks: Kopecks;
  budgetPerPerson: boolean;
  allowMultiStore: boolean;
  includeDeliveryInBudget: boolean;
  preferredRetailers: string[];
  city: string | null;
  selectedStoreIds: string[];
  equipmentCodes: string[];
  dislikedCategories: string[];
  favouriteIngredientIds: string[];
  dislikedIngredientIds: string[];
  onboardingStep: number;
  onboardingCompletedAt: string | null;
}

export interface AllergenDto {
  allergenId: string;
  code: string;
  nameRu: string;
  severity: string;
  note: string | null;
}

export interface RestrictionDto {
  restrictionId: string;
  code: string;
  nameRu: string;
  kind: string;
  isHard: boolean;
  note: string | null;
}

export interface PantryItemDto {
  id: string;
  ingredientId: string;
  ingredientNameRu: string;
  quantityGrams: number;
  expiryDate: string | null;
  isExpired: boolean;
  addedAt: string;
}

export interface UserSnapshotDto {
  user: SnapshotUserDto;
  profile: ProfileDto | null;
  preferences: PreferencesDto | null;
  allergens: AllergenDto[];
  restrictions: RestrictionDto[];
  pantry: PantryItemDto[];
  favourites: string[];
  excludedRecipes: { recipeId: string; reason: string | null }[];
  personalExclusions: string[];
  missingForPlan: string[];
}

export interface WeightUpdateDto {
  weightKg: number;
  kcalTarget: number | null;
}

// ───────────────────────────── Nutrition ─────────────────────────────

export interface MacroSplitDto {
  proteinG: number;
  fatG: number;
  carbsG: number;
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
}

export interface NutritionTargetDto {
  allowed: boolean;
  blockedReasons: string[];
  notices: string[];
  basis: string[];
  bmrKcal: number | null;
  tdeeKcal: number | null;
  kcalTarget: number | null;
  activityFactor: number | null;
  macros: MacroSplitDto | null;
  approximate: true;
  formulaName: 'MIFFLIN_ST_JEOR';
}

/** Ответ `GET /nutrition/targets` (к персональным ориентирам добавлены возраст и цели). */
export interface NutritionTargetsDto extends NutritionTargetDto {
  ageYears: number;
  goals: string[];
}

export interface NutritionPreviewDto extends NutritionTargetDto {
  ageYears: number;
  goals: string[];
  safetyLimits: {
    adultMinAgeYears: number;
    weightMinKg: number;
    weightMaxKg: number;
    heightMinCm: number;
    heightMaxCm: number;
  };
}

export interface NutritionRulesDto {
  formula: string;
  formulaRationale: string;
  noDeficitPolicy: string;
  activityFactors: Record<string, number>;
  jobActivityAddendum: Record<string, number | string>;
  trainingAddendum: Record<string, number>;
  macroRules: Record<string, unknown>;
  safetyLimits: Record<string, number>;
  goals: string[];
  approximate: true;
}

// ───────────────────────────── Reference ─────────────────────────────

export interface AllergenRefDto {
  id: string;
  code: string;
  nameRu: string;
  descriptionRu: string | null;
  severity: string;
}

export interface RestrictionRefDto {
  id: string;
  code: string;
  nameRu: string;
  kind: string;
  isHard: boolean;
  descriptionRu: string | null;
}

export interface UnitRefDto {
  id: string;
  code: string;
  nameRu: string;
  kind: string;
  gramsEquivalent: number | null;
  mlEquivalent: number | null;
}

export interface EquipmentRefDto {
  id: string;
  code: string;
  nameRu: string;
}

export interface TagRefDto {
  id: string;
  code: string;
  nameRu: string;
}

export interface IngredientRefDto {
  id: string;
  code: string;
  nameRu: string;
  category: string;
  storageClass: string;
  defaultUnitId: string | null;
  nutritionKnown: boolean;
  nutrition: {
    kcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    confidence: string;
  } | null;
}

export interface EnumsDto {
  goals: readonly string[];
  cuisines: readonly string[];
  activityLevels: readonly string[];
  jobActivities: readonly string[];
  trainingIntensities: readonly string[];
  sexes: readonly string[];
  mealTypes: readonly string[];
  difficulties: readonly string[];
  recipeCategories: readonly string[];
  dislikeCategories: readonly string[];
  unitKinds: readonly string[];
  storageClasses: readonly string[];
  labelsRu: Record<string, Record<string, string>>;
  defaults: {
    daysCount: number;
    householdSize: number;
    weeklyBudgetKopecks: number;
    mealsPerDay: number;
  };
}

// ───────────────────────────── Recipes ─────────────────────────────
// Реальные маршруты (apps/api/src/modules/recipes/recipes.controller.ts):
// GET /recipes, GET /recipes/favourites, GET /recipes/:slug (uuid или slug),
// GET /recipes/:slug/substitutions, POST/DELETE /recipes/:slug/favourite,
// POST/DELETE /recipes/:slug/exclude.
// Поиск и карточка открыты без авторизации (@Public): аноним получает safeForUser = null
// и safety.requiresAuth = true — персональных причин отказа у анонима нет.

export interface NutritionPerServingDto {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface RecipeListItemDto {
  id: string;
  slug: string;
  titleRu: string;
  descriptionRu: string;
  category: string;
  cuisine: string;
  servingsDefault: number;
  cookMinutes: number;
  prepMinutes: number;
  difficulty: string;
  isVegetarian: boolean;
  isVegan: boolean;
  tags: string[];
  imageKey: string | null;
  nutritionPerServing: NutritionPerServingDto;
  /** true, если КБЖУ посчитаны из подтверждённых данных ингредиентов. */
  nutritionExact: boolean;
  /** Доля массы рецептурных ингредиентов без подтверждённой ценности (0…1). */
  unknownShare: number;
  /** null — запрос без авторизации: персональную безопасность сервер не вычислял. */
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

/** Персональная безопасность блюда: для анонима safeForUser = null и requiresAuth = true. */
export interface RecipeSafetyDto {
  safeForUser: boolean | null;
  unsafeReasons: string[];
  requiresAuth: boolean;
}

export interface RecipeDto extends RecipeListItemDto {
  original: { url: string; title: string; servingSize: string; kcal: number; proteinG: number; fatG: number; carbsG: number } | null;
  ingredients: RecipeIngredientDto[];
  steps: RecipeStepDto[];
  equipmentCodes: string[];
  safety: RecipeSafetyDto;
}

export interface FavouriteRecipeDto extends RecipeListItemDto {
  isFavourite: true;
  isExcluded: boolean;
}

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


// ───────────────────────────── Сети и каталог ─────────────────────────────
// Реальные маршруты: GET /retailers (адаптеры и их состояние), POST /retailers/sync (ADMIN),
// GET /retailers/sync-runs (ADMIN), GET /catalog/retailers, GET /catalog/stores?city=,
// GET /catalog/products?q=&limit= (только сети пользователя), GET /catalog/products/:id,
// POST /catalog/import (ADMIN), GET /catalog/sync-runs (ADMIN).
// Внимание: доставка и минимум заказа в этих ответах — в рублях (deliveryFeeRub/minOrderRub),
// цены товаров — в копейках (priceKopecks). В UI не смешивать эти единицы.

export interface RetailerDto {
  code: string;
  nameRu: string;
  adapterKey: string;
  providerKind: string;
  requiresApiKey: boolean;
  adapterConfigured: boolean;
  deliveryAvailable: boolean;
  deliveryFeeRub: number | null;
  minOrderRub: number | null;
  isActive: boolean;
  lastSyncAt: string | null;
  syncStatus: string;
  productsCount: number;
  storesCount: number;
}

export interface RetailersDto {
  retailers: RetailerDto[];
  availableAdapters: { adapterKey: string; configured: boolean }[];
  syncEnabled: boolean;
  demoCatalogAllowed: boolean;
}

export interface RetailerSyncResultDto {
  syncRunId: string;
  productsSeen: number;
  pricesSeen: number;
}

export interface SyncRunDto {
  id: string;
  retailerCode: string;
  retailerNameRu: string;
  status: string;
  sourceType: string;
  productsSeen: number;
  pricesSeen: number;
  errorText: string | null;
  startedAt: string;
  finishedAt: string | null;
}

/** GET /catalog/sync-runs отдаёт тот же view, что и GET /retailers/sync-runs. */
export type CatalogSyncRunDto = SyncRunDto;

/** Товар каталога: ProductView из apps/api плюс признаки свежести цены (CatalogProductDto). */
export interface CatalogProductDto {
  id: string;
  retailerCode: string;
  retailerNameRu: string;
  externalProductId: string;
  titleRu: string;
  brand: string | null;
  category: string;
  barcode: string | null;
  packageQuantity: number;
  packageGrams: number | null;
  packageMl: number | null;
  compositionRu: string | null;
  compositionKnown: boolean;
  nutritionKnown: boolean;
  allergensKnown: boolean;
  sourceType: string;
  sourceName: string;
  imageUrl: string | null;
  priceKopecks: Kopecks | null;
  oldPriceKopecks: Kopecks | null;
  discountPercent: number | null;
  promoNote: string | null;
  priceFetchedAt: string | null;
  staleAfterHours: number | null;
  availability: string;
  availabilityConfirmed: boolean;
  availabilityCheckedAt: string | null;
  ingredients: { ingredientId: string; nameRu: string; matchScore: number }[];
  /** Цена устарела, непригодна или имеет демо-происхождение. */
  priceStale: boolean;
  /** Демо-цена: показывать её как реальную цену сети нельзя. */
  isDemoCatalog: boolean;
  /** Возраст цены в часах (null — даты получения нет). */
  priceAgeHours: number | null;
  /** Пояснение на русском из доменной оценки свежести («цена получена 5 ч назад», «цены нет»). */
  freshnessLabel: string;
}

export interface CatalogSearchResultDto {
  items: CatalogProductDto[];
  total: number;
  limit: number;
  /** Сети, которые разрешены пользователю: поиск идёт только по ним. */
  retailerCodes: string[];
  /** Ни одной реальной цены в выдаче: каталог демо или пуст. */
  isDemoCatalog: boolean;
}

/** Сеть в ответе каталога: адаптера нет, autoSyncAvailable всегда false. */
export interface CatalogRetailerDto {
  id: string;
  code: string;
  nameRu: string;
  adapterKey: string;
  providerKind: string;
  requiresApiKey: boolean;
  deliveryAvailable: boolean;
  deliveryFeeRub: number | null;
  minOrderRub: number | null;
  isActive: boolean;
  lastSyncAt: string | null;
  syncStatus: string | null;
  productsCount: number;
  storesCount: number;
  autoSyncAvailable: false;
}

export interface CatalogRetailersDto {
  retailers: CatalogRetailerDto[];
  notice: string;
}

export interface CatalogStoreDto {
  id: string;
  retailerCode: string;
  retailerNameRu: string;
  externalStoreId: string;
  nameRu: string;
  city: string;
  region: string | null;
  address: string | null;
}

export interface CatalogStoresDto {
  stores: CatalogStoreDto[];
  city: string | null;
}

export interface CatalogImportResultDto {
  syncRunId: string;
  retailerCode: string;
  sourceType: string;
  isDemoCatalog: boolean;
  linesTotal: number;
  productsImported: number;
  pricesImported: number;
  linksCreated: number;
  errors: { line: number; message: string }[];
  notice: string;
}

// ───────────────────────────── Telegram ─────────────────────────────
// GET /telegram/status, POST /telegram/link-code, DELETE /telegram/link.
// link-code возвращает 503 INTEGRATION_UNAVAILABLE, если бот не настроен.

export interface TelegramStatusDto {
  linked: boolean;
  botUsername: string | null;
  linkedAt: string | null;
  lastSeenAt: string | null;
  botConfigured: boolean;
}

export interface TelegramLinkCodeDto {
  code: string;
  expiresAt: string;
  botUsername: string | null;
  deepLink: string | null;
}

// ───────────────────────────── Планы (рационы) ─────────────────────────────

export interface PlannedMealDto {
  id: string;
  mealType: string;
  servings: number;
  isManual: boolean;
  excludeReason: string | null;
  minutes: number;
  recipe: {
    id: string;
    slug: string;
    titleRu: string;
    category: string;
    cuisine: string;
    difficulty: string;
    cookMinutes: number;
    prepMinutes: number;
    servingsDefault: number;
    isVegetarian: boolean;
    isVegan: boolean;
  };
}

export interface PlanDayDto {
  dayIndex: number;
  date: string | null;
  meals: PlannedMealDto[];
}

export interface PlanNutritionDto {
  perServing: { kcal: number; proteinG: number; fatG: number; carbsG: number };
  total: { kcal: number; proteinG: number; fatG: number; carbsG: number };
  servings: number;
  exact: boolean;
  unknownShare: number;
}

export interface PlanViewDto {
  id: string;
  version: number;
  status: string;
  startDate: string | null;
  daysCount: number;
  householdSize: number;
  budgetKopecks: Kopecks;
  usesDemoCatalog: boolean;
  inputChecksum: string;
  generator: string;
  optimalGuaranteed: false;
  target: NutritionTargetDto | null;
  safetyNotices: string[];
  warnings: string[];
  nutrition: PlanNutritionDto | null;
  /** Доля целевой калорийности, которую реально покрывает план (0.2 = 20%). */
  energyCoverage: number | null;
  /** Средняя калорийность и БЖУ на человека в сутки. */
  perPersonPerDay: { kcal: number; proteinG: number; fatG: number; carbsG: number } | null;
  cookMinutesPerDay: { dayIndex: number; minutes: number }[];
  days: PlanDayDto[];
  rejectedCandidatesSample: { slot: string; dayIndex: number; recipeId: string; reason: string }[];
  decisionLogSample: { subjectType: string; subjectId: string; code: string; messageRu: string }[];
  createdAt: string | null;
}

export interface ReplaceMealResultDto {
  id: string;
  recipeId: string;
  titleRu: string;
  isManual: true;
}

export interface SetServingsResultDto {
  id: string;
  servings: number;
}

export interface ExcludeMealResultDto {
  removed: true;
  recipeId: string;
}

export interface SubstituteResultDto {
  id: string;
  ingredientId: string;
  nameRu: string;
}

export interface ArchiveResultDto {
  archived: true;
}

// ───────────────────────────── Baskets ─────────────────────────────

export interface BasketItemAlternativeDto {
  productId: string;
  titleRu: string;
  retailerNameRu: string;
  lineTotalKopecks: Kopecks;
  deltaKopecks: Kopecks;
  reasonRu: string;
}

export interface BasketItemDto {
  id: string;
  productId: string;
  titleRu: string;
  ingredientNameRu: string | null;
  retailerCode: string | null;
  retailerNameRu: string | null;
  packages: number;
  packageHint: string;
  unitPriceKopecks: Kopecks;
  lineTotalKopecks: Kopecks;
  requiredGrams: number;
  purchasedGrams: number;
  leftoverGrams: number;
  fromPantry: boolean;
  priceFetchedAt: string | null;
  priceStale: boolean;
  sourceType: string;
  availability: string;
  availabilityConfirmed: boolean;
  reasons: { code: string; messageRu: string }[];
  alternatives: BasketItemAlternativeDto[];
}

export interface BasketStoreDto {
  retailerCode: string | null;
  retailerNameRu: string;
  itemCount: number;
  subtotalKopecks: Kopecks;
  deliveryKopecks: Kopecks;
  minOrderKopecks: Kopecks | null;
  minOrderMet: boolean;
}

export interface BasketViewDto {
  id: string;
  mealPlanId: string;
  status: string;
  totalKopecks: Kopecks;
  productsKopecks: Kopecks;
  deliveryKopecks: Kopecks;
  budgetKopecks: Kopecks;
  withinBudget: boolean;
  isFeasible: boolean;
  lowerBoundKopecks: Kopecks;
  optimalGuaranteed: false;
  usesDemoCatalog: boolean;
  computedAt: string | null;
  stores: BasketStoreDto[];
  items: BasketItemDto[];
  unmetDemands: { ingredientNameRu: string; shortfallGrams: number }[];
  remediations: { kind: string; messageRu: string; savingKopecks: Kopecks; subjectType: string; subjectId: string }[];
  warnings: string[];
  priceFreshness: { staleCount: number; oldestFetchedAt: string | null; newestFetchedAt: string | null };
  shoppingListId: string | null;
}

// ───────────────────────────── Shopping lists ─────────────────────────────

export interface ShoppingListSummaryDto {
  id: string;
  createdAt: string | null;
  closedAt: string | null;
  itemCount: number;
  totalKopecks: Kopecks;
}

export interface ShoppingListItemDto {
  id: string;
  nameRu: string;
  quantityText: string;
  neededForRecipes: string[];
  isChecked: boolean;
  isExcluded: boolean;
  packages: number | null;
  lineTotalKopecks: Kopecks | null;
  productId: string | null;
  sourceType: string | null;
  position: number;
}

export interface ShoppingListGroupDto {
  retailerCode: string | null;
  retailerNameRu: string | null;
  subtotalKopecks: Kopecks;
  deliveryKopecks: Kopecks;
  minOrderKopecks: Kopecks | null;
  minOrderMet: boolean | null;
  items: ShoppingListItemDto[];
}

export interface ShoppingListViewDto {
  id: string;
  mealPlanId: string | null;
  basketId: string | null;
  createdAt: string | null;
  closedAt: string | null;
  itemCount: number;
  checkedCount: number;
  excludedCount: number;
  totalKopecks: Kopecks;
  groups: ShoppingListGroupDto[];
}

export interface UpdateShoppingItemResultDto {
  id: string;
  isChecked: boolean;
  isExcluded: boolean;
  quantityText: string;
}

export interface ReplaceProductResultDto {
  id: string;
  productId: string;
  nameRu: string;
  priceKopecks: Kopecks;
}

// ───────────────────────────── Прочее ─────────────────────────────

export interface ExportDto {
  [section: string]: unknown;
}
