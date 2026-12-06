import { Inject, Injectable } from '@nestjs/common';
import { GOALS, type Difficulty, type Goal } from '@nutriweek/shared';
import type { UserContext } from '@nutriweek/domain';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { badRequest, unauthorized } from '../../common/errors/app-error.js';
import { dateFromIso, num } from '../../common/mapping/numeric.js';
import { NUTRITION_SERVICE_TOKEN } from '../nutrition/nutrition.service.js';
import type { NutritionService } from '../nutrition/nutrition.service.js';

export const USER_CONTEXT_SERVICE_TOKEN = 'USER_CONTEXT_SERVICE';

const COMPLEXITY: Difficulty[] = ['EASY', 'MEDIUM', 'HARD'];
const MEAL_SLOTS = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;

/**
 * Собирает доменный UserContext из БД: ограничения, предпочтения, кладовку,
 * снимок профиля. Один источник правды для планировщика, корзины и рецептов.
 */
@Injectable()
export class UserContextService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(NUTRITION_SERVICE_TOKEN) private readonly nutrition: NutritionService,
  ) {}

  async build(userId: string): Promise<UserContext> {
    const [user, profile, preferences, allergens, restrictions, exclusions, favourites, ingredientPrefs, pantry] =
      await Promise.all([
        this.db.user.findUnique({ where: { id: userId } }),
        this.db.userProfile.findUnique({ where: { userId } }),
        this.db.userPreferences.findUnique({ where: { userId } }),
        this.db.userAllergen.findMany({ where: { userId }, include: { allergen: true } }),
        this.db.userDietaryRestriction.findMany({ where: { userId }, include: { restriction: true } }),
        this.db.recipeExclusion.findMany({ where: { userId }, select: { recipeId: true } }),
        this.db.recipeFavourite.findMany({ where: { userId }, select: { recipeId: true } }),
        this.db.userIngredientPreference.findMany({ where: { userId } }),
        this.db.userPantryItem.findMany({ where: { userId } }),
      ]);

    if (!user || user.status !== 'ACTIVE') {
      throw unauthorized('Сессия недействительна: аккаунт закрыт или заблокирован');
    }
    // Профиль обязателен для расчётов (рацион, нормы, персональные фильтры).
    // Просмотр каталога рецептов без профиля не проходит через build(): см.
    // recipes.service.loadRows — там каталог открывается и без профиля.
    if (!profile) {
      throw badRequest(
        'Нельзя строить рацион без заполненного профиля: укажите дату рождения, пол и рост или вес',
      );
    }

    const dislikedIngredientIds = ingredientPrefs
      .filter((row) => row.sentiment === 'DISLIKED')
      .map((row) => row.ingredientId)
      .sort();
    const favouriteIngredientIds = ingredientPrefs
      .filter((row) => row.sentiment === 'FAVOURITE')
      .map((row) => row.ingredientId)
      .sort();

    const activeRetailers = await this.db.retailer.findMany({
      where: { isActive: true },
      select: { code: true },
      orderBy: { code: 'asc' },
    });
    const activeCodes = activeRetailers.map((row) => row.code);
    const preferred = (preferences?.preferredRetailers ?? []).filter((code) => activeCodes.includes(code));

    return {
      userId,
      allergens: allergens.map((row) => ({
        allergenId: row.allergenId,
        code: row.allergen.code,
        nameRu: row.allergen.nameRu,
        severity: row.severity,
      })),
      restrictionCodes: restrictions.map((row) => row.restriction.code),
      personalExclusions: await this.personalExclusionTexts(userId),
      favouriteIngredientIds,
      dislikedIngredientIds,
      dislikedCategories: preferences?.dislikedCategories ?? [],
      excludedRecipeIds: exclusions.map((row) => row.recipeId).sort(),
      favouriteRecipeIds: favourites.map((row) => row.recipeId).sort(),
      goals: this.goals(preferences?.goals ?? []),
      cuisines: preferences?.cuisines ?? [],
      spiceLevel: num(preferences?.spiceLevel, 1),
      varietyLevel: num(preferences?.varietyLevel, 4),
      maxCookMinutesPerMeal: num(preferences?.maxCookMinutesPerMeal, 45),
      maxCookMinutesPerDay: num(preferences?.maxCookMinutesPerDay, 120),
      complexityAllowance: this.complexity(preferences?.complexityAllowance ?? []),
      maxRepeatSameRecipePerWeek: num(preferences?.maxRepeatSameRecipePerWeek, 2),
      householdSize: num(preferences?.householdSize, 1),
      mealsPerDay: num(preferences?.mealsPerDay, 3),
      useBreakfast: preferences?.useBreakfast ?? true,
      useLunch: preferences?.useLunch ?? true,
      useDinner: preferences?.useDinner ?? true,
      useSnacks: preferences?.useSnacks ?? true,
      batchCooking: preferences?.batchCooking ?? false,
      weeklyBudgetKopecks: num(preferences?.weeklyBudgetKopecks, 600_000),
      budgetPerPerson: preferences?.budgetPerPerson ?? false,
      allowMultiStore: preferences?.allowMultiStore ?? false,
      includeDeliveryInBudget: preferences?.includeDeliveryInBudget ?? true,
      preferredRetailerCodes: preferred,
      retailerCodes: preferred.length > 0 ? preferred : activeCodes,
      equipmentCodes: preferences?.equipmentCodes ?? [],
      pantry: pantry.map((row) => ({
        ingredientId: row.ingredientId,
        quantityGrams: row.quantityGrams,
        expiryDate: row.expiryDate,
      })),
      profile: this.nutrition.toSnapshot(profile),
    };
  }

  /** Розничные сети, разрешённые для расчёта: выбор пользователя или все активные. */
  async retailerCodesFor(userId: string, requested?: string[]): Promise<string[]> {
    const active = await this.db.retailer.findMany({
      where: { isActive: true },
      select: { code: true },
      orderBy: { code: 'asc' },
    });
    const activeCodes = active.map((row) => row.code);

    if (requested && requested.length > 0) {
      const unknown = requested.filter((code) => !activeCodes.includes(code));
      if (unknown.length > 0) {
        throw badRequest(`Неизвестные магазины: ${unknown.join(', ')}`);
      }
      return [...new Set(requested)];
    }

    const preferences = await this.db.userPreferences.findUnique({ where: { userId } });
    const preferred = (preferences?.preferredRetailers ?? []).filter((code) => activeCodes.includes(code));
    return preferred.length > 0 ? preferred : activeCodes;
  }

  async cityFor(userId: string): Promise<string | null> {
    const preferences = await this.db.userPreferences.findUnique({ where: { userId } });
    return preferences?.city ?? null;
  }

  async storeIdsFor(userId: string): Promise<string[]> {
    const preferences = await this.db.userPreferences.findUnique({ where: { userId } });
    return preferences?.selectedStoreIds ?? [];
  }

  /** Дата начала рациона: начало недели по Москве, если дата не передана. */
  resolveStartDate(value?: string): Date {
    if (value) return dateFromIso(value);
    const now = new Date();
    const moscowOffsetMs = 3 * 3_600_000;
    const local = new Date(now.getTime() + moscowOffsetMs);
    const weekday = (local.getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - weekday));
    return monday;
  }

  private async personalExclusionTexts(userId: string): Promise<string[]> {
    const rows = await this.db.userPersonalExclusion.findMany({ where: { userId }, select: { text: true } });
    return rows.map((row) => row.text).sort();
  }

  private goals(values: string[]): Goal[] {
    const known = values.filter((value): value is Goal => (GOALS as readonly string[]).includes(value));
    return known.length > 0 ? [...new Set(known)] : ['BALANCED'];
  }

  private complexity(values: string[]): Difficulty[] {
    const known = values.filter((value): value is Difficulty => COMPLEXITY.includes(value as Difficulty));
    return known.length > 0 ? known : ['EASY', 'MEDIUM'];
  }

  /** Используется в тестах: слоты, которые планировщик вообще рассматривает. */
  static activeSlotsOf(context: UserContext): string[] {
    const slots: string[] = [];
    if (context.useBreakfast) slots.push(MEAL_SLOTS[0]);
    if (context.useLunch) slots.push(MEAL_SLOTS[1]);
    if (context.useDinner) slots.push(MEAL_SLOTS[2]);
    if (context.useSnacks && context.mealsPerDay >= 4) slots.push(MEAL_SLOTS[3]);
    return slots;
  }
}

