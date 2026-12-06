/**
 * Доменные типы NutriWeek.
 *
 * Это «порты» бизнес-логики: domain-пакет не знает ни о Prisma, ни о NestJS,
 * ни о Next.js. repositories в apps/api превращают строки БД в эти структуры,
 * поэтому тот же код будет использовать Telegram-бот.
 */

import type {
  ActivityLevel,
  AvailabilityStatus,
  Confidence,
  Cuisine,
  Difficulty,
  Goal,
  JobActivity,
  MealType,
  RecipeCategory,
  Sex,
  SourceType,
  StorageClass,
  TrainingIntensity,
  UnitKind,
} from '@nutriweek/shared';

export type {
  ActivityLevel,
  AvailabilityStatus,
  Confidence,
  Cuisine,
  Difficulty,
  Goal,
  JobActivity,
  MealType,
  RecipeCategory,
  Sex,
  SourceType,
  StorageClass,
  TrainingIntensity,
  UnitKind,
} from '@nutriweek/shared';

// ─────────────────────────── Справочники ───────────────────────────

export interface UnitView {
  id: string;
  code: string;
  nameRu: string;
  kind: UnitKind;
  gramsEquivalent: number | null;
  mlEquivalent: number | null;
}

export interface NutritionPerBase {
  /** База: 100 г или 100 мл. */
  perBase: number;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fiberG: number | null;
  sugarG: number | null;
  saturatedFatG: number | null;
  saltG: number | null;
  confidence: Confidence;
  sourceName: string;
}

export interface IngredientView {
  id: string;
  code: string;
  nameRu: string;
  category: string;
  storageClass: StorageClass;
  defaultUnitId: string;
  /**
   * Справочная масса одной единицы измерения для этого ингредиента
   * (например 55 г для «шт» яйца). Нужна, когда у единицы нет собственного
   * веса; используется только как явное приближение.
   */
  unitMassGrams?: number | null;
  nutritionKnown: boolean;
  compositionKnown: boolean;
  nutrition: NutritionPerBase | null;
  /** Подтверждённые аллергены ингредиента (коды реестра аллергенов). */
  allergenCodes: string[];
  /** Возможное следовое присутствие (коды реестра). */
  traceAllergenCodes: string[];
}

export interface RecipeIngredientView {
  id: string;
  recipeId: string;
  ingredientId: string;
  unitId: string;
  /** Количество на servingsDefault порций рецепта. */
  quantity: number;
  position: number;
  isOptional: boolean;
  isMain: boolean;
  note: string | null;
  substituteGroup: string | null;
}

export interface RecipeStepView {
  position: number;
  textRu: string;
  minutes: number | null;
}

export interface RecipeView {
  id: string;
  slug: string;
  titleRu: string;
  descriptionRu: string;
  category: RecipeCategory;
  cuisine: Cuisine | string;
  servingsDefault: number;
  cookMinutes: number;
  prepMinutes: number;
  difficulty: Difficulty;
  isVegetarian: boolean;
  isVegan: boolean;
  nutritionKnown: boolean;
  imageKey: string | null;
  tags: string[];
  equipmentCodes: string[];
  ingredients: RecipeIngredientView[];
  steps: RecipeStepView[];
}

// ─────────────────────────── Каталог магазинов ───────────────────────────

export interface PriceView {
  productId: string;
  storeId: string | null;
  priceKopecks: number;
  oldPriceKopecks: number | null;
  discountPercent: number | null;
  promoNote: string | null;
  currency: string;
  regionCode: string | null;
  sourceType: SourceType;
  sourceName: string;
  fetchedAt: Date;
  staleAfterHours: number;
}

export interface StoreTerms {
  retailerId: string;
  retailerCode: string;
  retailerNameRu: string;
  deliveryAvailable: boolean;
  deliveryFeeKopecks: number | null;
  minOrderKopecks: number | null;
}

export interface ProductCandidate {
  productId: string;
  ingredientId: string;
  retailerId: string;
  retailerCode: string;
  retailerNameRu: string;
  storeId: string | null;
  titleRu: string;
  brand: string | null;
  category: string;
  unitId: string;
  /** Количество базовых единиц в упаковке (например 9 яиц). */
  packageQuantity: number;
  /** Масса упаковки в граммах (null, если товар штучный без массы). */
  packageGrams: number | null;
  packageMl: number | null;
  priceKopecks: number;
  oldPriceKopecks: number | null;
  discountPercent: number | null;
  promoNote: string | null;
  sourceType: SourceType;
  sourceName: string;
  priceFetchedAt: Date;
  staleAfterHours: number;
  availability: AvailabilityStatus;
  /** true, если наличие подтверждено источником данных, а не подразумевается. */
  availabilityConfirmed: boolean;
  availabilityCheckedAt: Date;
  allergenCodes: string[];
  allergensKnown: boolean;
  compositionKnown: boolean;
  nutritionKnown: boolean;
  nutrition: NutritionPerBase | null;
  matchScore: number;
}

// ─────────────────────────── Пользовательские ограничения ───────────────────────────

export interface UserContext {
  userId: string;
  /** Аллергии пользователя: жёсткое ограничение. */
  allergens: { allergenId: string; code: string; nameRu: string; severity: 'MILD' | 'MODERATE' | 'SEVERE' }[];
  /** Коды ограничений (VEGETARIAN, VEGAN и т.д.). */
  restrictionCodes: string[];
  /** Явно исключённые пользователем продукты (текст) — сопоставляются с категориями/названиями. */
  personalExclusions: string[];
  favouriteIngredientIds: string[];
  dislikedIngredientIds: string[];
  dislikedCategories: string[];
  excludedRecipeIds: string[];
  favouriteRecipeIds: string[];
  goals: Goal[];
  cuisines: string[];
  spiceLevel: number;
  varietyLevel: number;
  maxCookMinutesPerMeal: number;
  maxCookMinutesPerDay: number;
  complexityAllowance: Difficulty[];
  maxRepeatSameRecipePerWeek: number;
  householdSize: number;
  mealsPerDay: number;
  useBreakfast: boolean;
  useLunch: boolean;
  useDinner: boolean;
  useSnacks: boolean;
  batchCooking: boolean;
  weeklyBudgetKopecks: number;
  budgetPerPerson: boolean;
  allowMultiStore: boolean;
  includeDeliveryInBudget: boolean;
  preferredRetailerCodes: string[];
  retailerCodes: string[];
  equipmentCodes: string[];
  pantry: { ingredientId: string; quantityGrams: number; expiryDate: Date | null }[];
  profile: ProfileSnapshot;
}

export interface ProfileSnapshot {
  birthDate: Date;
  ageYears: number;
  sex: Sex;
  heightCm: number | null;
  weightKg: number | null;
  activityLevel: ActivityLevel;
  jobActivity: JobActivity;
  trainingPerWeek: number;
  trainingIntensity: TrainingIntensity;
  isPregnantOrLactating: boolean;
  hasChronicDisease: boolean;
  hasEatingDisorderHistory: boolean;
}

// ─────────────────────────── Питание ───────────────────────────

export interface MacroGrams {
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface MacroSplit extends MacroGrams {
  proteinPct: number;
  fatPct: number;
  carbsPct: number;
}

export interface NutritionTarget {
  /** false — персональные числовые ориентиры не рассчитываются (безопасность). */
  allowed: boolean;
  /** Причина, по которой расчёт запрещён (для показа пользователю). */
  blockedReasons: string[];
  /** Предупреждения, которые всегда показываются рядом с результатом. */
  notices: string[];
  /** Параметры, повлиявшие на расчёт (прозрачность). */
  basis: string[];
  bmrKcal: number | null;
  tdeeKcal: number | null;
  kcalTarget: number | null;
  activityFactor: number | null;
  macros: MacroSplit | null;
  /** Оценка приблизительна по своей природе. */
  approximate: true;
  formulaName: 'MIFFLIN_ST_JEOR';
}

export interface RecipeNutrition {
  /** На одну порцию. */
  perServing: { kcal: number; proteinG: number; fatG: number; carbsG: number };
  /** На весь рецепт при указанном числе порций. */
  total: { kcal: number; proteinG: number; fatG: number; carbsG: number };
  servings: number;
  /** true, если КБЖУ рассчитаны из подтверждённых данных ингредиентов. */
  exact: boolean;
  /** доля веса рецептурных ингредиентов без подтверждённой питательной ценности. */
  unknownShare: number;
}

// ─────────────────────────── Рацион ───────────────────────────

export interface PlannedMealDraft {
  dayIndex: number;
  mealType: MealType;
  recipeId: string;
  servings: number;
  /** Признак ручной установки (не перестраивается автоматически). */
  manual: boolean;
}

export interface PlanDraft {
  daysCount: number;
  householdSize: number;
  startDate: Date;
  meals: PlannedMealDraft[];
  /** Итоговые показатели рациона (null, если персональный расчёт запрещён). */
  nutrition: RecipeNutrition | null;
  /**
   * Доля целевой калорийности, которую план реально покрывает:
   * 1.0 — план совпадает с расчётной нормой на домохозяйство в сутки.
   * null, если цель неизвестна или расчёт запрещён правилами безопасности.
   */
  energyCoverage?: number | null;
  /** Средняя КБЖУ на одного человека в сутки (null при запрете персонального расчёта). */
  perPersonPerDay?: { kcal: number; proteinG: number; fatG: number; carbsG: number } | null;
  totalCookMinutesPerDay: { dayIndex: number; minutes: number }[];
  decisionLog: DecisionRecord[];
  warnings: string[];
  inputChecksum: string;
}

// ─────────────────────────── Корзина ───────────────────────────

export type ReasonCode =
  | 'CHEAPEST_UNIT_PRICE'
  | 'CHEAPEST_TOTAL_PACKAGE'
  | 'LEFTOVER_REUSE'
  | 'PANTRY_COVERED'
  | 'AVAILABILITY_RISK'
  | 'STALE_PRICE'
  | 'DEMO_SOURCE'
  | 'ALLERGEN_EXCLUDED'
  | 'COMPOSITION_UNKNOWN'
  | 'OUT_OF_STOCK_EXCLUDED'
  | 'PREFERENCE_MATCH'
  | 'PREFERRED_RETAILER'
  | 'MIN_ORDER_ADJUSTMENT'
  | 'DELIVERY_FEE_INCLUDED'
  | 'STORE_COUNT_REDUCED'
  | 'SUBSTITUTED_CHEAPER'
  | 'PACKAGING_OVERBUY'
  | 'BUDGET_TIGHT'
  | 'APPROXIMATE_UNIT'
  | 'ENERGY_COVERAGE'
  | 'NO_CANDIDATES';

export interface DecisionRecord {
  subjectType: 'meal' | 'product' | 'ingredient' | 'store' | 'plan' | 'budget';
  subjectId: string;
  code: ReasonCode;
  /** Человекочитаемое объяснение на русском. */
  messageRu: string;
  meta?: Record<string, string | number | boolean | null>;
}

export interface IngredientDemand {
  ingredientId: string;
  ingredientNameRu: string;
  /** Всего нужно по рецептам, г. */
  requiredGrams: number;
  /** Покрыто продуктами пользователя, г. */
  pantryCoveredGrams: number;
  /** Остаток после покупок, г. */
  leftoverGrams: number;
  /** Сколько покупок/позиций покрыли спрос. */
  purchaseGrams: number;
  shortfallGrams: number;
  usedBy: { recipeId: string; recipeTitleRu: string; mealType: MealType; grams: number }[];
}

export interface BasketItemDraft {
  productId: string;
  retailerId: string;
  retailerCode: string;
  retailerNameRu: string;
  storeId: string | null;
  ingredientId: string;
  ingredientNameRu: string;
  titleRu: string;
  brand: string | null;
  packages: number;
  unitPriceKopecks: number;
  lineTotalKopecks: number;
  requiredGrams: number;
  purchasedGrams: number;
  leftoverGrams: number;
  fromPantry: boolean;
  priceFetchedAt: Date;
  priceStale: boolean;
  sourceType: SourceType;
  availability: AvailabilityStatus;
  availabilityConfirmed: boolean;
  decisions: DecisionRecord[];
  alternatives: BasketAlternative[];
}

export interface BasketAlternative {
  productId: string;
  titleRu: string;
  retailerNameRu: string;
  lineTotalKopecks: number;
  deltaKopecks: number;
  unitPriceKopecks: number;
  reasonRu: string;
}

export interface StoreSummaryDraft {
  retailerId: string;
  retailerCode: string;
  retailerNameRu: string;
  itemCount: number;
  subtotalKopecks: number;
  deliveryKopecks: number;
  minOrderKopecks: number | null;
  minOrderMet: boolean;
  note: string | null;
}

export interface BasketDraft {
  totalKopecks: number;
  productsKopecks: number;
  deliveryKopecks: number;
  budgetKopecks: number;
  withinBudget: boolean;
  /** Нижняя оценочная граница стоимости допустимого решения (оценка, не гарантия оптимальности). */
  lowerBoundKopecks: number;
  items: BasketItemDraft[];
  stores: StoreSummaryDraft[];
  demands: IngredientDemand[];
  decisions: DecisionRecord[];
  remediations: RemediationDraft[];
  usesDemoCatalog: boolean;
  /** true, если алгоритм не может гарантировать оптимальность (ограничение перебора). */
  optimalGuaranteed: false;
  unmetDemands: { ingredientId: string; ingredientNameRu: string; shortfallGrams: number }[];
}

export interface RemediationDraft {
  kind: 'CHEAPER_ALTERNATIVE' | 'REMOVE_SNACKS' | 'INCREASE_BUDGET' | 'REDUCE_STORES' | 'REDUCE_SERVINGS' | 'ALLOW_SIMPLER_RECIPES';
  messageRu: string;
  /** Оценка экономии в копейках (0 — действие без прямой экономии, например поднять бюджет). */
  savingKopecks: number;
  /** На что влияет действие: конкретный товар, сеть, план или рецепт. */
  subjectType: 'product' | 'store' | 'plan' | 'recipe' | 'budget';
  subjectId: string;
  meta?: Record<string, string | number | boolean | null>;
}

// ─────────────────────────── Результаты фильтров ───────────────────────────

export interface RecipeFilterResult {
  accepted: RecipeView[];
  rejected: { recipe: RecipeView; reasonCode: 'ALLERGEN' | 'RESTRICTION' | 'DISLIKED' | 'EQUIPMENT' | 'COOK_TIME' | 'DIFFICULTY' | 'EXCLUDED_BY_USER' | 'UNKNOWN_ALLERGENS'; detail: string }[];
}
