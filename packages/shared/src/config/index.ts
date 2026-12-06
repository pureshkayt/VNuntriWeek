/**
 * Центральная конфигурация NutriWeek.
 *
 * Все числовые правила бизнес-логики (коэффициенты активности, правила БЖУ,
 * окна актуальности цен, параметры оптимизации) описаны здесь и используются
 * одинаково из backend, frontend и будущего Telegram-бота.
 *
 * Изменение названия продукта, валюты и локали — только здесь.
 */

export const APP_BRAND = {
  name: 'NutriWeek',
  tagline: 'Питание на неделю без лишней головной боли',
  /** Название вынесено в конфигурацию: переопределяется переменной окружения APP_NAME. */
  envOverrideKey: 'APP_NAME',
} as const;

export const APP_LOCALE = {
  locale: 'ru-RU',
  currency: 'RUB',
  currencyMinorUnit: 100, // 1 RUB = 100 копеек
  defaultTimezone: 'Europe/Moscow',
  firstDayOfWeek: 1, // понедельник
} as const;

export const PLAN_DEFAULTS = {
  daysCount: 7,
  householdSize: 1,
  weeklyBudgetKopecks: 600_000, // 6 000 ₽
  mealsPerDay: 3,
} as const;

/**
 * Коэффициенты физической активности (mults к BMR).
 * Источник модели: общепринятые диапазоны коэффициентов активности при формуле
 * Mifflin–St Jeor. Значения детерминированы и не изменяются алгоритмом.
 */
export const ACTIVITY_FACTORS = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  HIGH: 1.725,
  ATHLETE: 1.9,
} as const;

/**
 * Дополнительная надбавка за регулярные тренировки.
 * Модель: 0.1 на уровень интенсивности при наличии регулярных тренировок.
 * Итоговый коэффициент ограничивается максимумом ATHLETE, чтобы не завышать оценку.
 */
export const TRAINING_ADDENDUM = {
  LOW: 0.05,
  MODERATE: 0.1,
  HIGH: 0.15,
  maxTotalFactor: 1.9,
  /** Интенсивность применяется полностью при >=2 тренировках в неделю. */
  fullAtLeastPerWeek: 2,
  /** При 1 тренировке в неделю надбавка берётся вполовину. */
  halfAtPerWeek: 1,
  halfMultiplier: 0.5,
} as const;

/**
 * Надбавка/скидка за активность основной работы.
 * Применяется к базовому коэффициенту активности и ограничена снизу 1.1,
 * чтобы не оценивать TDEE ниже базального обмена.
 */
export const JOB_ACTIVITY_ADDENDUM = {
  SEDENTARY: -0.05,
  MIXED: 0,
  PHYSICAL: 0.1,
  minTotalFactor: 1.1,
} as const;

/**
 * Ориентировочные доли макронутриентов от суточной энергетической ценности.
 * Жёсткие пределы исключают экстремальные ratios.
 */
export const MACRO_RULES = {
  balanced: { proteinPct: 0.25, fatPct: 0.3, carbsPct: 0.45 },
  active: { proteinPct: 0.3, fatPct: 0.3, carbsPct: 0.4 },
  maintenance: { proteinPct: 0.25, fatPct: 0.3, carbsPct: 0.45 },
  /** Границы безопасности: приложение не выдаёт рационы вне этих диапазонов. */
  limits: {
    proteinPctMin: 0.15,
    proteinPctMax: 0.35,
    fatPctMin: 0.2,
    fatPctMax: 0.4,
    carbsPctMin: 0.35,
    carbsPctMax: 0.6,
    kcalMinAdultFemale: 1600,
    kcalMinAdultMale: 1800,
    kcalMax: 4200,
  },
  gramsPerKcal: { protein: 4, fat: 9, carbs: 4 },
} as const;

/** Возрастные границы безопасности персональных расчётов. */
export const SAFETY_LIMITS = {
  adultMinAgeYears: 18,
  profileHeightMinCm: 120,
  profileHeightMaxCm: 230,
  profileWeightMinKg: 35,
  profileWeightMaxKg: 250,
  profileAgeMaxYears: 100,
} as const;

/**
 * Ценность остатка упаковки (0..1): насколько оставшиеся граммы «стоят» своих
 * денег. Сухие продукты используются повторно почти полностью, свежая зелень и
 * рыба — почти нет. Используется при выборе упаковки с избытком.
 */
export const LEFTOVER_REUSE_VALUE = {
  DRY_GOODS: 0.9,
  CANNED: 0.8,
  CONDIMENTS: 0.7,
  FROZEN: 0.6,
  DAIRY: 0.35,
  FRESH_PRODUCE: 0.25,
  MEAT_FISH: 0.15,
  OTHER: 0.3,
} as const;

/** Актуальность данных каталога. */
export const PRICE_FRESHNESS = {
  defaultStaleAfterHours: 48,
  demoStaleAfterHours: 0, // демо-данные всегда помечаются как демонстрационные
  warnAfterHours: 24,
  maxUsefulAgeHours: 168,
} as const;

/** Параметры формирования рациона и оптимизации корзины. */
export const OPTIMIZER_DEFAULTS = {
  maxCandidates: 400,
  maxIterations: 1200,
  maxStoreCount: 3,
  /** Мягкие штрафы (чем меньше, тем лучше). Все веса нормированы и документированы. */
  weights: {
    cost: 1.0,
    preferenceMatch: 0.6,
    variety: 0.45,
    nutritionFit: 0.55,
    cookTime: 0.3,
    leftoverReuse: 0.35,
    storeCount: 0.25,
    repetition: 0.4,
    availabilityRisk: 0.7,
  },
  /** Допуск бюджета: решение считается удовлетворительным, если стоимость <= budget * (1 + tolerance). */
  budgetTolerance: 0.02,
  timeUpMs: 20_000,
} as const;

/** Поддерживаемые торговые сети (первоначальный рынок — Россия). */
export const RETAILERS = [
  { code: 'magnit', nameRu: 'Магнит', adapterKey: 'magnit' },
  { code: 'yarche', nameRu: 'Ярче', adapterKey: 'yarche' },
  { code: 'pyaterochka', nameRu: 'Пятёрочка', adapterKey: 'pyaterochka' },
  { code: 'samokat', nameRu: 'Самокат', adapterKey: 'samokat' },
] as const;

// MEAL_TYPES определён в i18n.ts и реэкспортируется оттуда: одно определение на весь продукт.

export const SESSION = {
  cookieName: 'nw_session',
  csrfCookieName: 'nw_csrf',
  csrfHeaderName: 'x-csrf-token',
  ttlMs: 1000 * 60 * 60 * 24 * 14, // 14 суток
  cookieNameSecretPlaceholder: 'SESSION_COOKIE_NAME',
} as const;

export const RATE_LIMIT = {
  defaultWindowMs: 60_000,
  defaultMax: 120,
  authWindowMs: 15 * 60_000,
  authMax: 10,
  planGenerationWindowMs: 60_000,
  planGenerationMax: 6,
  botWindowMs: 60_000,
  botMax: 30,
} as const;

export const PRIVACY = {
  consentVersion: '2026-12',
  purposes: [
    'расчёт персональных пищевых ориентиров и подбор рациона',
    'формирование списков покупок и оптимизация корзины',
    'уведомления о состоянии рациона и каталогов',
  ],
  /** Минимизация: эти поля не собираются и не хранятся. */
  notCollected: [
    'точные замеры тела (объёмы, процент жира)',
    'медицинские анализы и диагнозы (кроме добровольных флагов безопасности)',
    'точные адреса проживания (используется только город/регион)',
  ],
} as const;
