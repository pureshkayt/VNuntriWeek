/**
 * Общие доменные словари. Используются backend, frontend и ботом одинаково.
 */

export const ACTIVITY_LEVELS = ['SEDENTARY', 'LIGHT', 'MODERATE', 'HIGH', 'ATHLETE'] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

export const JOB_ACTIVITIES = ['SEDENTARY', 'MIXED', 'PHYSICAL'] as const;
export type JobActivity = (typeof JOB_ACTIVITIES)[number];

export const TRAINING_INTENSITIES = ['LOW', 'MODERATE', 'HIGH'] as const;
export type TrainingIntensity = (typeof TRAINING_INTENSITIES)[number];

export const SEXES = ['MALE', 'FEMALE'] as const;
export type Sex = (typeof SEXES)[number];

export const MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const RECIPE_CATEGORIES = [
  'BREAKFAST',
  'SOUP',
  'SALAD',
  'MAIN',
  'SIDE',
  'SNACK',
  'DESSERT',
  'SAUCE',
  'DRINK',
] as const;
export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number];

export const RESTRICTION_KINDS = [
  'ALLERGY',
  'INTOLERANCE',
  'VEGETARIAN',
  'VEGAN',
  'RELIGIOUS',
  'PERSONAL_EXCLUSION',
  'MEDICAL',
] as const;
export type RestrictionKind = (typeof RESTRICTION_KINDS)[number];

export const SOURCE_TYPES = [
  'DEMO',
  'OFFICIAL_API',
  'PARTNER_API',
  'USER_IMPORT',
  'MANUAL',
  'DERIVED',
] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const AVAILABILITY_STATUSES = ['UNKNOWN', 'IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK'] as const;
export type AvailabilityStatus = (typeof AVAILABILITY_STATUSES)[number];

export const CONFIDENCES = ['EXACT', 'ESTIMATED', 'UNKNOWN'] as const;
export type Confidence = (typeof CONFIDENCES)[number];

export const UNIT_KINDS = ['MASS', 'VOLUME', 'PIECE', 'OTHER'] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];

export const STORAGE_CLASSES = [
  'FRESH_PRODUCE',
  'DAIRY',
  'MEAT_FISH',
  'DRY_GOODS',
  'FROZEN',
  'CANNED',
  'CONDIMENTS',
  'OTHER',
] as const;
export type StorageClass = (typeof STORAGE_CLASSES)[number];

export const GOALS = [
  'BALANCED',
  'MAINTENANCE',
  'ACTIVE_FUEL',
  'VARIETY',
  'EASY_BUDGET_COOKING',
  'WEIGHT_LOSS',
  'WEIGHT_GAIN',
] as const;
export type Goal = (typeof GOALS)[number];

export const CUISINES = [
  'HOME',
  'EUROPEAN',
  'ASIAN',
  'MEDITERRANEAN',
  'CAUCASUS',
  'EVERYDAY',
] as const;
export type Cuisine = (typeof CUISINES)[number];

/** Русские подписи для интерфейса и объяснений оптимизатора. */
export const LABELS_RU = {
  activityLevel: {
    SEDENTARY: 'Минимальная активность',
    LIGHT: 'Лёгкая активность',
    MODERATE: 'Умеренная активность',
    HIGH: 'Высокая активность',
    ATHLETE: 'Высокая активность и тренировки',
  } satisfies Record<ActivityLevel, string>,
  jobActivity: {
    SEDENTARY: 'Сидячая работа',
    MIXED: 'Смешанная работа',
    PHYSICAL: 'Физически активная работа',
  } satisfies Record<JobActivity, string>,
  trainingIntensity: { LOW: 'Лёгкие', MODERATE: 'Средние', HIGH: 'Интенсивные' } satisfies Record<TrainingIntensity, string>,
  sex: { MALE: 'Мужской', FEMALE: 'Женский' } satisfies Record<Sex, string>,
  mealType: {
    BREAKFAST: 'Завтрак',
    LUNCH: 'Обед',
    DINNER: 'Ужин',
    SNACK: 'Перекус',
  } satisfies Record<MealType, string>,
  difficulty: { EASY: 'Простой', MEDIUM: 'Средний', HARD: 'Сложный' } satisfies Record<Difficulty, string>,
  dislikeCategory: {
    MEAT: 'Мясо',
    POULTRY: 'Птица',
    FISH: 'Рыба',
    SEAFOOD: 'Морепродукты',
    EGGS: 'Яйца',
    DAIRY: 'Молочные продукты',
    VEGETABLES: 'Овощи',
    FRUITS: 'Фрукты',
    GRAINS: 'Крупы и злаки',
    PASTA: 'Макароны',
    LEGUMES: 'Бобовые',
    NUTS: 'Орехи',
    MUSHROOMS: 'Грибы',
    SPICES: 'Специи',
    SWEET: 'Сладкое',
  } satisfies Record<DislikeCategory, string>,
  goal: {
    BALANCED: 'Сбалансированное повседневное питание',
    MAINTENANCE: 'Достаточная питательная ценность рациона',
    ACTIVE_FUEL: 'Питание с учётом физической активности',
    VARIETY: 'Больше разнообразия в рационе',
    EASY_BUDGET_COOKING: 'Удобное и экономное приготовление',
    WEIGHT_LOSS: 'Похудение (безопасный дефицит калорийности)',
    WEIGHT_GAIN: 'Набор мышечной массы (умеренный профицит калорийности)',
  } satisfies Record<Goal, string>,
  cuisine: {
    HOME: 'Домашняя кухня',
    EUROPEAN: 'Европейская кухня',
    ASIAN: 'Азиатская кухня',
    MEDITERRANEAN: 'Средиземноморская кухня',
    CAUCASUS: 'Кавказская кухня',
    EVERYDAY: 'Простые повседневные блюда',
  } satisfies Record<Cuisine, string>,
  availability: {
    UNKNOWN: 'Наличие не подтверждено',
    IN_STOCK: 'В наличии',
    LOW_STOCK: 'Мало в наличии',
    OUT_OF_STOCK: 'Нет в наличии',
  } satisfies Record<AvailabilityStatus, string>,
  source: {
    DEMO: 'Демонстрационные данные',
    OFFICIAL_API: 'Официальный API',
    PARTNER_API: 'Партнёрский API',
    USER_IMPORT: 'Импорт пользователя',
    MANUAL: 'Ручной ввод',
    DERIVED: 'Расчётные данные',
  } satisfies Record<SourceType, string>,
  confidence: { EXACT: 'Точные данные', ESTIMATED: 'Оценка', UNKNOWN: 'Нет данных' } satisfies Record<Confidence, string>,
} as const;

export const DISLIKE_CATEGORIES = [
  'MEAT',
  'POULTRY',
  'FISH',
  'SEAFOOD',
  'EGGS',
  'DAIRY',
  'VEGETABLES',
  'FRUITS',
  'GRAINS',
  'PASTA',
  'LEGUMES',
  'NUTS',
  'MUSHROOMS',
  'SPICES',
  'SWEET',
] as const;
export type DislikeCategory = (typeof DISLIKE_CATEGORIES)[number];
