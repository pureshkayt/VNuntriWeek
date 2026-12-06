/**
 * API-контракты (Zod). Один и тот же контракт используется:
 *  - серверной валидацией DTO в NestJS;
 *  - валидацией форм на frontend (React Hook Form + zodResolver-совместимые схемы);
 *  - будущим Telegram-ботом (те же входные данные для прикладных сервисов).
 *
 * Все входные данные пользователя проверяются на сервере независимо от клиентской валидации.
 */

import { z } from 'zod';

import {
  ACTIVITY_LEVELS,
  CUISINES,
  DIFFICULTIES,
  GOALS,
  MEAL_TYPES,
  RESTRICTION_KINDS,
  SEXES,
  TRAINING_INTENSITIES,
} from '../i18n.js';
import { PLAN_DEFAULTS, PRIVACY, SAFETY_LIMITS } from '../config/index.js';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const idSchema = z.string().uuid();
export const slugSchema = z
  .string()
  .min(3)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug должен быть строчным и без специальных символов');

const kopecksSchema = z.number().int().min(10_000, 'Бюджет не может быть меньше 100 ₽').max(10_000_000, 'Бюджет слишком большой');

// ───────────────────────────── Auth ─────────────────────────────

export const registerSchema = z.object({
  email: z.string().min(5).max(254).regex(emailRegex, 'Некорректный email'),
  password: z
    .string()
    .min(10, 'Пароль должен быть не короче 10 символов')
    .max(200, 'Пароль слишком длинный'),
  displayName: z.string().min(2).max(80).refine((v) => v.trim().length >= 2, 'Укажите имя'),
  timezone: z.string().min(1).max(64).default('Europe/Moscow'),
  consentAccepted: z.literal(true, { message: 'Требуется согласие на обработку данных' }),
  consentVersion: z.string().min(1).max(32).default(PRIVACY.consentVersion),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().min(5).max(254).regex(emailRegex, 'Некорректный email'),
  password: z.string().min(1).max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(10).max(200),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const requestPasswordResetSchema = z.object({
  email: z.string().min(5).max(254).regex(emailRegex, 'Некорректный email'),
});
export type RequestPasswordResetInput = z.infer<typeof requestPasswordResetSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(16).max(256),
  newPassword: z.string().min(10).max(200),
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// ───────────────────── Onboarding: шаг 1 — общая информация ─────────────────────

export const onboardingProfileSchema = z
  .object({
    birthDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД')
      .refine((v) => !Number.isNaN(Date.parse(v)), 'Некорректная дата'),
    sex: z.enum(SEXES),
    heightCm: z.number().int().min(SAFETY_LIMITS.profileHeightMinCm).max(SAFETY_LIMITS.profileHeightMaxCm).optional(),
    weightKg: z
      .number()
      .multipleOf(0.1, 'Масса тела указывается с точностью до 0,1 кг')
      .min(SAFETY_LIMITS.profileWeightMinKg)
      .max(SAFETY_LIMITS.profileWeightMaxKg)
      .optional(),
    activityLevel: z.enum(ACTIVITY_LEVELS).default('LIGHT'),
    jobActivity: z.enum(['SEDENTARY', 'MIXED', 'PHYSICAL']).default('SEDENTARY'),
    trainingPerWeek: z.number().int().min(0).max(21).default(0),
    trainingIntensity: z.enum(TRAINING_INTENSITIES).default('LOW'),
    isPregnantOrLactating: z.boolean().default(false),
    hasChronicDisease: z.boolean().default(false),
    hasEatingDisorderHistory: z.boolean().default(false),
    medicalNote: z.string().max(500).optional(),
  })
  .refine((data) => Boolean(data.heightCm) || Boolean(data.weightKg), {
    message: 'Укажите рост или вес — хотя бы один параметр нужен для расчёта',
    path: ['heightCm'],
  });
export type OnboardingProfileInput = z.infer<typeof onboardingProfileSchema>;

/** Публичный калькулятор норм: те же ограничения, ничего не сохраняется. */
export const nutritionPreviewSchema = onboardingProfileSchema.and(
  z.object({
    goals: z.array(z.enum(GOALS)).min(1).max(GOALS.length).default(['BALANCED']),
  }),
);
export type NutritionPreviewInput = z.infer<typeof nutritionPreviewSchema>;

export const weightUpdateSchema = z.object({
  weightKg: z
    .number()
    .multipleOf(0.1, 'Масса тела указывается с точностью до 0,1 кг')
    .min(SAFETY_LIMITS.profileWeightMinKg)
    .max(SAFETY_LIMITS.profileWeightMaxKg),
});
export type WeightUpdateInput = z.infer<typeof weightUpdateSchema>;

// ───────────────────── Onboarding: шаги 2–3 — цели и предпочтения ─────────────────────

export const preferencesSchema = z.object({
  goals: z.array(z.enum(GOALS)).min(1, 'Выберите хотя бы одну цель').max(GOALS.length),
  cuisines: z.array(z.enum(CUISINES)).max(CUISINES.length).default(['HOME', 'EVERYDAY']),
  favouriteIngredientIds: z.array(idSchema).max(120).default([]),
  dislikedIngredientIds: z.array(idSchema).max(120).default([]),
  dislikedCategories: z
    .array(
      z.enum([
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
      ]),
    )
    .default([]),
  spiceLevel: z.number().int().min(0).max(3).default(1),
  varietyLevel: z.number().int().min(1).max(5).default(4),
  maxCookMinutesPerMeal: z.number().int().min(5).max(240).default(45),
  maxCookMinutesPerDay: z.number().int().min(15).max(600).default(120),
  complexityAllowance: z.array(z.enum(DIFFICULTIES)).min(1).default(['EASY', 'MEDIUM']),
  maxRepeatSameRecipePerWeek: z.number().int().min(1).max(7).default(2),
});
export type PreferencesInput = z.infer<typeof preferencesSchema>;

// ───────────────────── Onboarding: шаг 4 — аллергии и ограничения ─────────────────────

export const restrictionsSchema = z.object({
  allergenIds: z.array(idSchema).max(40).default([]),
  allergenSeverities: z
    .array(z.object({ allergenId: idSchema, severity: z.enum(['MILD', 'MODERATE', 'SEVERE']) }))
    .max(40)
    .default([]),
  restrictionCodes: z.array(z.union([z.enum(RESTRICTION_KINDS), z.string().regex(/^[a-z][a-z0-9_]{1,63}$/)])).max(40).default([]),
  /** Явно указанные исключения продуктов пользователя (не из справочника). */
  personalExclusions: z.array(z.string().min(2).max(120)).max(60).default([]),
});
export type RestrictionsInput = z.infer<typeof restrictionsSchema>;

// ───────────────────── Onboarding: шаг 5 — организация питания ─────────────────────

export const organizationSchema = z.object({
  householdSize: z.number().int().min(1).max(12).default(PLAN_DEFAULTS.householdSize),
  mealsPerDay: z.number().int().min(2).max(6).default(3),
  useBreakfast: z.boolean().default(true),
  useLunch: z.boolean().default(true),
  useDinner: z.boolean().default(true),
  useSnacks: z.boolean().default(true),
  batchCooking: z.boolean().default(false),
  equipmentCodes: z.array(z.string().min(2).max(64)).max(40).default([]),
});
export type OrganizationInput = z.infer<typeof organizationSchema>;

// ───────────────────── Onboarding: шаг 6 — бюджет и магазины ─────────────────────

export const budgetRetailerSchema = z.object({
  weeklyBudgetKopecks: kopecksSchema,
  budgetPerPerson: z.boolean().default(false),
  retailerCodes: z.array(z.string().min(2).max(40)).min(1, 'Выберите хотя бы один магазин').max(10),
  city: z.string().min(2).max(80),
  storeIds: z.array(idSchema).max(20).default([]),
  allowMultiStore: z.boolean().default(false),
  includeDeliveryInBudget: z.boolean().default(true),
  preferredRetailers: z.array(z.string().min(2).max(40)).max(10).default([]),
  pantryItems: z
    .array(
      z.object({
        ingredientId: idSchema,
        quantityGrams: z.number().int().min(1).max(100_000),
        expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
    )
    .max(80)
    .default([]),
});
export type BudgetRetailerInput = z.infer<typeof budgetRetailerSchema>;

export const onboardingCompleteSchema = z.object({ confirm: z.literal(true) });

// ───────────────────── Планирование ─────────────────────

export const generatePlanSchema = z.object({
  daysCount: z.number().int().min(1).max(14).default(7),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД')
    .optional(),
  householdSize: z.number().int().min(1).max(12).optional(),
  weeklyBudgetKopecks: kopecksSchema.optional(),
  retailerCodes: z.array(z.string().min(2).max(40)).min(1).max(10).optional(),
  allowDemoCatalogFallback: z.boolean().default(true),
  idempotencyKey: z.string().min(8).max(128).optional(),
});
export type GeneratePlanInput = z.infer<typeof generatePlanSchema>;

export const replaceMealSchema = z.object({
  mealId: idSchema,
  recipeId: idSchema.optional(),
  /** Если recipeId не указан — система сама подбирает замену, исключая текущее блюдо. */
  excludeRecipeIds: z.array(idSchema).max(20).default([]),
  servings: z.number().int().min(1).max(20).optional(),
});
export type ReplaceMealInput = z.infer<typeof replaceMealSchema>;

export const setServingsSchema = z.object({
  mealId: idSchema,
  servings: z.number().int().min(1).max(20),
});
export type SetServingsInput = z.infer<typeof setServingsSchema>;

export const excludeMealSchema = z.object({
  mealId: idSchema,
  reason: z.string().max(200).optional(),
});
export type ExcludeMealInput = z.infer<typeof excludeMealSchema>;

export const substituteIngredientSchema = z.object({
  mealId: idSchema,
  recipeIngredientId: idSchema,
  ingredientId: idSchema,
});
export type SubstituteIngredientInput = z.infer<typeof substituteIngredientSchema>;

export const recalcBasketSchema = z.object({
  mealPlanId: idSchema,
  idempotencyKey: z.string().min(8).max(128).optional(),
});

// ───────────────────── Списки покупок ─────────────────────

export const updateListItemSchema = z
  .object({
    /**
     * Необязателен: позиция уже задана в пути (/shopping-lists/items/:itemId).
     * Если клиент передаёт itemId, он обязан совпадать с itemId из пути —
     * проверяет это контроллер.
     */
    itemId: idSchema.optional(),
    isChecked: z.boolean().optional(),
    isExcluded: z.boolean().optional(),
    quantityPackages: z.number().int().min(0).max(500).optional(),
  })
  .refine(
    (data) => data.isChecked !== undefined || data.isExcluded !== undefined || data.quantityPackages !== undefined,
    { message: 'Нужно указать хотя бы одно изменение: isChecked, isExcluded или quantityPackages' },
  );
export type UpdateListItemInput = z.infer<typeof updateListItemSchema>;

export const replaceListItemProductSchema = z.object({
  /** Необязателен: позиция уже задана в пути. При совпадении с путём не обязателен. */
  itemId: idSchema.optional(),
  productId: idSchema,
});

// ───────────────────── Каталог и администрирование ─────────────────────

/**
 * Схема читается в двух контекстах: как ZodValidationPipe для query-параметров
 * (Express отдаёт их СТРОКАМИ) и как прямой parse в тестах/коде (native-значения).
 * Поэтому каждое числовое/булево поле принимает оба варианта: native value ИЛИ
 * query-строку с явной проверкой формата (молчаливое приведение мусора к 0 запрещено).
 */
const queryableInt = (min: number, max: number) =>
  z.union([
    z.number().int().min(min).max(max),
    z
      .string()
      .regex(/^\d+$/, 'Ожидается целое число')
      .transform((value) => Number.parseInt(value, 10))
      .refine((value) => value >= min && value <= max, `Диапазон ${min}–${max}`),
  ]);

const queryableBool = z.union([
  z.boolean(),
  z.enum(['true', 'false', '1', '0']).transform((value) => value === 'true' || value === '1'),
]);

export const recipeSearchSchema = z.object({
  q: z.string().max(120).optional(),
  category: z.enum([
    'BREAKFAST',
    'SOUP',
    'SALAD',
    'MAIN',
    'SIDE',
    'SNACK',
    'DESSERT',
    'SAUCE',
    'DRINK',
  ]).optional(),
  cuisine: z.array(z.enum(CUISINES)).max(6).optional(),
  tags: z.array(z.string().min(2).max(40)).max(10).optional(),
  maxCookMinutes: queryableInt(5, 600).optional(),
  difficulties: z.array(z.enum(DIFFICULTIES)).max(3).optional(),
  vegetarianOnly: queryableBool.optional(),
  veganOnly: queryableBool.optional(),
  page: queryableInt(1, 10_000).default(1),
  pageSize: queryableInt(1, 100).default(24),
});
export type RecipeSearchInput = z.infer<typeof recipeSearchSchema>;

export const catalogImportSchema = z.object({
  retailerCode: z.string().min(2).max(40),
  format: z.enum(['CSV', 'JSON']),
  sourceName: z.string().min(2).max(120),
  /** Base64-содержимое файла либо уже распарсенные строки. */
  dataBase64: z.string().min(10).max(8_000_000).optional(),
  rows: z.array(z.record(z.string(), z.unknown())).max(20_000).optional(),
  asDemo: z.boolean().default(false),
});
export type CatalogImportInput = z.infer<typeof catalogImportSchema>;

export const retailerSyncSchema = z.object({
  retailerCode: z.string().min(2).max(40),
  city: z.string().max(80).optional(),
  force: z.boolean().default(false),
});

/**
 * Числовой параметр query-строки HTTP. Браузер и fetch передают query-параметры
 * только строками («limit=10»), поэтому без приведения типа корректный запрос
 * отклонялся бы кодом 422. Для тела запроса (JSON) это не используется.
 */
const queryIntSchema = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

export const adminUserQuerySchema = z.object({
  q: z.string().max(120).optional(),
  page: queryIntSchema(1, 10_000).default(1),
  pageSize: queryIntSchema(1, 100).default(25),
});

export const mealTypeArraySchema = z.array(z.enum(MEAL_TYPES));

// ───────────────────── pantry: учёт того, что уже есть дома ─────────────────────

export const pantryItemSchema = z.object({
  ingredientId: idSchema,
  quantityGrams: z.number().int().min(1).max(100_000),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД').optional(),
});
export type PantryItemInput = z.infer<typeof pantryItemSchema>;

export const pantryUpdateSchema = z.object({
  quantityGrams: z.number().int().min(0).max(100_000).optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Дата в формате ГГГГ-ММ-ДД').optional(),
});
export type PantryUpdateInput = z.infer<typeof pantryUpdateSchema>;

export const ingredientQuerySchema = z.object({
  q: z.string().min(1).max(80).optional(),
  category: z.string().max(60).optional(),
  limit: queryIntSchema(1, 200).default(50),
});
export type IngredientQueryInput = z.infer<typeof ingredientQuerySchema>;

export const displayNameSchema = z.object({
  displayName: z.string().min(2).max(80),
});
export type DisplayNameInput = z.infer<typeof displayNameSchema>;
export type ReplaceListItemProductInput = z.infer<typeof replaceListItemProductSchema>;
export type RetailerSyncInput = z.infer<typeof retailerSyncSchema>;
export type AdminUserQueryInput = z.infer<typeof adminUserQuerySchema>;

// ───────────────────── Ответы (ошибки) ─────────────────────

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
