import { Inject, Injectable } from '@nestjs/common';
import {
  PRIVACY,
  RESTRICTION_KINDS,
  type BudgetRetailerInput,
  type OnboardingProfileInput,
  type OrganizationInput,
  type PantryItemInput,
  type PantryUpdateInput,
  type PreferencesInput,
  type RestrictionsInput,
} from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { AUDIT_SERVICE_TOKEN, AuditService } from '../../common/audit/audit.service.js';
import { SESSION_SERVICE_TOKEN, SessionService } from '../../common/auth/session.service.js';
import type { RequestMeta } from '../../common/auth/session.service.js';
import { dateFromIso, isoDate, isoDateTime, toFixed } from '../../common/mapping/numeric.js';
import { badRequest, notFound, unprocessable } from '../../common/errors/app-error.js';

export const USERS_SERVICE_TOKEN = 'USERS_SERVICE';

export interface ProfileView {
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

export interface PreferencesView {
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
  weeklyBudgetKopecks: number;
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

export interface AllergenView {
  allergenId: string;
  code: string;
  nameRu: string;
  severity: string;
  note: string | null;
}

export interface RestrictionView {
  restrictionId: string;
  code: string;
  nameRu: string;
  kind: string;
  isHard: boolean;
  note: string | null;
}

export interface PantryView {
  id: string;
  ingredientId: string;
  ingredientNameRu: string;
  quantityGrams: number;
  expiryDate: string | null;
  isExpired: boolean;
  addedAt: string;
}

export interface UserSnapshot {
  user: {
    id: string;
    email: string;
    displayName: string;
    role: string;
    timezone: string;
    locale: string;
    createdAt: string;
  };
  profile: ProfileView | null;
  preferences: PreferencesView | null;
  allergens: AllergenView[];
  restrictions: RestrictionView[];
  pantry: PantryView[];
  favourites: string[];
  excludedRecipes: { recipeId: string; reason: string | null }[];
  /** Личные исключения продуктов (текст): нужны UI, чтобы не терять введённое между сессиями. */
  personalExclusions: string[];
  /** Чего не хватает, чтобы построить план (для шагов онбординга в UI). */
  missingForPlan: string[];
}

const ageOn = (birthDate: Date, asOf: Date): number => {
  let years = asOf.getUTCFullYear() - birthDate.getUTCFullYear();
  const before =
    asOf.getUTCMonth() < birthDate.getUTCMonth() ||
    (asOf.getUTCMonth() === birthDate.getUTCMonth() && asOf.getUTCDate() < birthDate.getUTCDate());
  if (before) years -= 1;
  return years;
};

@Injectable()
export class UsersService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditService,
    @Inject(SESSION_SERVICE_TOKEN) private readonly sessions: SessionService,
  ) {}

  /** Активный пользователь (soft-delete учитывается). */
  async requireActiveUser(userId: string) {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt || user.status !== 'ACTIVE') {
      throw notFound('Пользователь не найден');
    }
    return user;
  }

  async snapshot(userId: string, asOf = new Date()): Promise<UserSnapshot> {
    const user = await this.requireActiveUser(userId);

    const [profile, preferences, allergens, restrictions, pantry, favourites, excluded, personalExclusions] =
      await Promise.all([
        this.db.userProfile.findUnique({ where: { userId } }),
        this.db.userPreferences.findUnique({ where: { userId } }),
        this.db.userAllergen.findMany({ where: { userId }, include: { allergen: true } }),
        this.db.userDietaryRestriction.findMany({ where: { userId }, include: { restriction: true } }),
        this.db.userPantryItem.findMany({
          where: { userId },
          include: { ingredient: { select: { id: true, nameRu: true } } },
          orderBy: { addedAt: 'asc' },
        }),
        this.db.recipeFavourite.findMany({ where: { userId } }),
        this.db.recipeExclusion.findMany({ where: { userId } }),
        this.db.userPersonalExclusion.findMany({ where: { userId }, orderBy: { text: 'asc' } }),
      ]);

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        timezone: user.timezone,
        locale: user.locale,
        createdAt: user.createdAt.toISOString(),
      },
      profile: profile ? this.toProfileView(profile, asOf) : null,
      preferences: preferences ? await this.toPreferencesView(preferences) : null,
      allergens: allergens.map((row) => ({
        allergenId: row.allergenId,
        code: row.allergen.code,
        nameRu: row.allergen.nameRu,
        severity: row.severity,
        note: row.note,
      })),
      restrictions: restrictions.map((row) => ({
        restrictionId: row.restrictionId,
        code: row.restriction.code,
        nameRu: row.restriction.nameRu,
        kind: row.restriction.kind,
        isHard: row.restriction.isHard,
        note: row.note,
      })),
      pantry: pantry.map((row) => ({
        id: row.id,
        ingredientId: row.ingredientId,
        ingredientNameRu: row.ingredient.nameRu,
        quantityGrams: row.quantityGrams,
        expiryDate: isoDate(row.expiryDate),
        isExpired: row.expiryDate ? row.expiryDate.getTime() < asOf.getTime() : false,
        addedAt: row.addedAt.toISOString(),
      })),
      favourites: favourites.map((row) => row.recipeId),
      excludedRecipes: excluded.map((row) => ({ recipeId: row.recipeId, reason: row.reason })),
      personalExclusions: personalExclusions.map((row) => row.text),
      missingForPlan: this.missingForPlan(profile, preferences),
    };
  }

  private missingForPlan(
    profile: Awaited<ReturnType<PrismaService['userProfile']['findUnique']>>,
    preferences: Awaited<ReturnType<PrismaService['userPreferences']['findUnique']>>,
  ): string[] {
    const missing: string[] = [];
    if (!profile) missing.push('profile');
    if (!preferences || preferences.goals.length === 0) missing.push('goals');
    if (!preferences || preferences.preferredRetailers.length === 0) missing.push('retailers');
    if (!preferences || !preferences.city) missing.push('city');
    return missing;
  }

  private toProfileView(
    profile: NonNullable<Awaited<ReturnType<PrismaService['userProfile']['findUnique']>>>,
    asOf: Date,
  ): ProfileView {
    return {
      birthDate: isoDate(profile.birthDate) ?? '',
      ageYears: ageOn(profile.birthDate, asOf),
      sex: profile.sex,
      heightCm: profile.heightCm,
      weightKg: profile.weightKg === null ? null : toFixed(profile.weightKg, 2),
      weightUpdatedAt: isoDateTime(profile.weightUpdatedAt),
      activityLevel: profile.activityLevel,
      jobActivity: profile.jobActivity,
      trainingPerWeek: profile.trainingPerWeek,
      trainingIntensity: profile.trainingIntensity,
      isPregnantOrLactating: profile.isPregnantOrLactating,
      hasChronicDisease: profile.hasChronicDisease,
      hasEatingDisorderHistory: profile.hasEatingDisorderHistory,
      medicalNote: profile.medicalNote,
      updatedAt: profile.updatedAt.toISOString(),
    };
  }

  private async toPreferencesView(
    preferences: NonNullable<Awaited<ReturnType<PrismaService['userPreferences']['findUnique']>>>,
  ): Promise<PreferencesView> {
    const ingredientPrefs = await this.db.userIngredientPreference.findMany({ where: { userId: preferences.userId } });
    return {
      goals: preferences.goals,
      cuisines: preferences.cuisines,
      spiceLevel: preferences.spiceLevel,
      varietyLevel: preferences.varietyLevel,
      maxCookMinutesPerMeal: preferences.maxCookMinutesPerMeal,
      maxCookMinutesPerDay: preferences.maxCookMinutesPerDay,
      complexityAllowance: preferences.complexityAllowance,
      maxRepeatSameRecipePerWeek: preferences.maxRepeatSameRecipePerWeek,
      householdSize: preferences.householdSize,
      mealsPerDay: preferences.mealsPerDay,
      useBreakfast: preferences.useBreakfast,
      useLunch: preferences.useLunch,
      useDinner: preferences.useDinner,
      useSnacks: preferences.useSnacks,
      batchCooking: preferences.batchCooking,
      weeklyBudgetKopecks: preferences.weeklyBudgetKopecks,
      budgetPerPerson: preferences.budgetPerPerson,
      allowMultiStore: preferences.allowMultiStore,
      includeDeliveryInBudget: preferences.includeDeliveryInBudget,
      preferredRetailers: preferences.preferredRetailers,
      city: preferences.city,
      selectedStoreIds: preferences.selectedStoreIds,
      equipmentCodes: preferences.equipmentCodes,
      dislikedCategories: preferences.dislikedCategories,
      favouriteIngredientIds: ingredientPrefs.filter((row) => row.sentiment === 'FAVOURITE').map((row) => row.ingredientId),
      dislikedIngredientIds: ingredientPrefs.filter((row) => row.sentiment === 'DISLIKED').map((row) => row.ingredientId),
      onboardingStep: preferences.onboardingStep,
      onboardingCompletedAt: isoDateTime(preferences.onboardingCompletedAt),
    };
  }

  async saveProfile(userId: string, input: OnboardingProfileInput): Promise<ProfileView> {
    await this.requireActiveUser(userId);
    const birthDate = dateFromIso(input.birthDate);
    const asOf = new Date();
    const age = ageOn(birthDate, asOf);
    if (age < 0 || age > 120) {
      throw unprocessable('Дата рождения выглядит некорректно: проверьте формат ГГГГ-ММ-ДД');
    }

    const data = {
      userId,
      birthDate,
      sex: input.sex,
      heightCm: input.heightCm ?? null,
      weightKg: input.weightKg ?? null,
      weightUpdatedAt: input.weightKg ? asOf : null,
      activityLevel: input.activityLevel,
      jobActivity: input.jobActivity,
      trainingPerWeek: input.trainingPerWeek,
      trainingIntensity: input.trainingIntensity,
      isPregnantOrLactating: input.isPregnantOrLactating,
      hasChronicDisease: input.hasChronicDisease,
      hasEatingDisorderHistory: input.hasEatingDisorderHistory,
      medicalNote: input.medicalNote ?? null,
    };

    const profile = await this.db.userProfile.upsert({
      where: { userId },
      create: data,
      update: {
        ...data,
        // Если вес не передан — не затираем ранее сохранённый вес.
        weightKg: input.weightKg ?? undefined,
        weightUpdatedAt: input.weightKg ? asOf : undefined,
      },
    });

    await this.touchOnboardingStep(userId, 1);
    await this.audit.record({
      actorUserId: userId,
      action: 'users.profile.save',
      entity: 'user_profile',
      entityId: userId,
      meta: { sex: input.sex, age, hasWeight: Boolean(input.weightKg) },
    });

    return this.toProfileView(profile, asOf);
  }

  async savePreferences(userId: string, input: PreferencesInput): Promise<PreferencesView> {
    await this.requireActiveUser(userId);
    await this.assertIngredientsExist(input.favouriteIngredientIds, input.dislikedIngredientIds);

    const data = {
      goals: input.goals,
      cuisines: input.cuisines,
      spiceLevel: input.spiceLevel,
      varietyLevel: input.varietyLevel,
      maxCookMinutesPerMeal: input.maxCookMinutesPerMeal,
      maxCookMinutesPerDay: input.maxCookMinutesPerDay,
      complexityAllowance: input.complexityAllowance,
      maxRepeatSameRecipePerWeek: input.maxRepeatSameRecipePerWeek,
    };

    await this.db.userPreferences.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });

    // Отношение к ингредиентам: FAVOURITE и DISLIKED взаимоисключающие для одного продукта.
    const ids = new Set([...input.favouriteIngredientIds, ...input.dislikedIngredientIds]);
    await this.db.userIngredientPreference.deleteMany({ where: { userId, ingredientId: { in: [...ids] } } });
    if (ids.size > 0) {
      await this.db.userIngredientPreference.createMany({
        data: [...ids].map((ingredientId) => ({
          userId,
          ingredientId,
          sentiment: input.dislikedIngredientIds.includes(ingredientId) ? 'DISLIKED' : 'FAVOURITE',
        })),
      });
    }

    const preferences = await this.touchOnboardingStep(userId, 2);
    await this.audit.record({
      actorUserId: userId,
      action: 'users.preferences.save',
      entity: 'user_preferences',
      entityId: userId,
      meta: { goals: input.goals.length, cuisines: input.cuisines.length, ingredients: ids.size },
    });

    return this.toPreferencesView(preferences);
  }

  async saveRestrictions(userId: string, input: RestrictionsInput): Promise<{ allergens: AllergenView[]; restrictions: RestrictionView[] }> {
    await this.requireActiveUser(userId);

    const allergens = input.allergenIds.length
      ? await this.db.allergen.findMany({ where: { id: { in: input.allergenIds } } })
      : [];
    const knownAllergenIds = new Set(allergens.map((row) => row.id));
    const unknownAllergens = input.allergenIds.filter((id) => !knownAllergenIds.has(id));
    if (unknownAllergens.length > 0) {
      throw unprocessable(`Неизвестные аллергены: ${unknownAllergens.join(', ')}. Используйте справочник GET /reference/allergens`);
    }

    const severityByAllergen = new Map(input.allergenSeverities.map((row) => [row.allergenId, row.severity]));
    const restrictions = input.restrictionCodes.length
      ? await this.db.dietaryRestriction.findMany({
          where: {
            OR: [
              { code: { in: input.restrictionCodes } },
              { code: { in: input.restrictionCodes.map((code) => code.toLowerCase()) } },
              { kind: { in: RESTRICTION_KINDS.filter(kind => input.restrictionCodes.includes(kind)) } },
            ],
          },
        })
      : [];
    const matchedCodes = new Set(restrictions.flatMap((row) => [row.code, row.kind]));
    const unknownRestrictions = input.restrictionCodes.filter((code) => !matchedCodes.has(code));
    if (unknownRestrictions.length > 0) {
      throw unprocessable(
        `Ограничения не найдены в справочнике: ${unknownRestrictions.join(', ')}. Доступные коды: GET /reference/restrictions`,
      );
    }

    await this.db.$transaction([
      this.db.userAllergen.deleteMany({ where: { userId } }),
      this.db.userDietaryRestriction.deleteMany({ where: { userId } }),
      this.db.userAllergen.createMany({
        data: allergens.map((allergen) => ({
          userId,
          allergenId: allergen.id,
          severity: severityByAllergen.get(allergen.id) ?? 'SEVERE',
        })),
      }),
      this.db.userDietaryRestriction.createMany({
        data: restrictions.map((restriction) => ({ userId, restrictionId: restriction.id })),
      }),
      this.db.userPersonalExclusion.deleteMany({ where: { userId } }),
      this.db.userPersonalExclusion.createMany({
        data: input.personalExclusions.map((text) => ({ userId, text })),
      }),
      this.db.user.update({ where: { id: userId }, data: { preferences: { update: { onboardingStep: 4 } } } }),
    ]);

    await this.audit.record({
      actorUserId: userId,
      action: 'users.restrictions.save',
      entity: 'user_allergens',
      entityId: userId,
      meta: { allergens: allergens.length, restrictions: restrictions.length, exclusions: input.personalExclusions.length },
    });

    return this.restrictionsView(userId);
  }

  async saveOrganization(userId: string, input: OrganizationInput): Promise<PreferencesView> {
    await this.requireActiveUser(userId);
    const data = {
      householdSize: input.householdSize,
      mealsPerDay: input.mealsPerDay,
      useBreakfast: input.useBreakfast,
      useLunch: input.useLunch,
      useDinner: input.useDinner,
      useSnacks: input.useSnacks,
      batchCooking: input.batchCooking,
      equipmentCodes: input.equipmentCodes,
    };

    await this.db.userPreferences.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    const preferences = await this.touchOnboardingStep(userId, 5);
    await this.audit.record({
      actorUserId: userId,
      action: 'users.organization.save',
      entity: 'user_preferences',
      entityId: userId,
      meta: { householdSize: input.householdSize, mealsPerDay: input.mealsPerDay },
    });
    return this.toPreferencesView(preferences);
  }

  async saveBudgetRetailers(userId: string, input: BudgetRetailerInput): Promise<PreferencesView> {
    const user = await this.requireActiveUser(userId);

    const retailers = await this.db.retailer.findMany({ where: { code: { in: input.retailerCodes }, isActive: true } });
    const known = new Set(retailers.map((row) => row.code));
    const unknown = input.retailerCodes.filter((code) => !known.has(code));
    if (unknown.length > 0) {
      throw unprocessable(
        `Магазины недоступны: ${unknown.join(', ')}. Доступные сети: GET /retailers${user.deletedAt ? '' : ''}`,
      );
    }

    if (input.storeIds.length > 0) {
      const stores = await this.db.retailerStore.count({ where: { id: { in: input.storeIds }, retailerId: { in: retailers.map((row) => row.id) } } });
      if (stores !== input.storeIds.length) {
        throw unprocessable('Часть выбранных магазинов не принадлежит выбранным сетям');
      }
    }

    const pantryIngredients = input.pantryItems.length
      ? await this.db.ingredient.findMany({ where: { id: { in: input.pantryItems.map((item) => item.ingredientId) } } })
      : [];
    const knownIngredients = new Set(pantryIngredients.map((row) => row.id));
    const unknownIngredients = input.pantryItems
      .map((item) => item.ingredientId)
      .filter((id) => !knownIngredients.has(id));
    if (unknownIngredients.length > 0) {
      throw unprocessable(`Неизвестные ингредиенты в списке «уже есть»: ${unknownIngredients.length} шт. Обновите справочник`);
    }

    const data = {
      weeklyBudgetKopecks: input.weeklyBudgetKopecks,
      budgetPerPerson: input.budgetPerPerson,
      allowMultiStore: input.allowMultiStore,
      includeDeliveryInBudget: input.includeDeliveryInBudget,
      preferredRetailers: input.preferredRetailers.length > 0 ? input.preferredRetailers : input.retailerCodes,
      city: input.city,
      selectedStoreIds: input.storeIds,
    };

    await this.db.userPreferences.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });

    // Полный перезапуск pantry-списка этим шагом — ожидаемое поведение онбординга.
    await this.db.$transaction([
      this.db.userPantryItem.deleteMany({ where: { userId } }),
      this.db.userPantryItem.createMany({
        data: input.pantryItems.map((item) => ({
          userId,
          ingredientId: item.ingredientId,
          quantityGrams: item.quantityGrams,
          expiryDate: item.expiryDate ? dateFromIso(item.expiryDate) : null,
        })),
      }),
    ]);

    const preferences = await this.touchOnboardingStep(userId, 6);
    await this.audit.record({
      actorUserId: userId,
      action: 'users.budget.save',
      entity: 'user_preferences',
      entityId: userId,
      meta: {
        weeklyBudgetKopecks: input.weeklyBudgetKopecks,
        retailers: input.retailerCodes,
        pantryItems: input.pantryItems.length,
      },
    });

    return this.toPreferencesView(preferences);
  }

  async completeOnboarding(userId: string): Promise<UserSnapshot> {
    const user = await this.requireActiveUser(userId);
    const snapshot = await this.snapshot(userId);
    if (snapshot.missingForPlan.length > 0) {
      throw unprocessable(
        `Онбординг не завершён: не хватает шагов ${snapshot.missingForPlan.join(', ')}`,
      );
    }
    const now = new Date();
    await this.db.userPreferences.update({
      where: { userId },
      data: { onboardingStep: 7, onboardingCompletedAt: now },
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'users.onboarding.complete',
      entity: 'user_preferences',
      entityId: userId,
      meta: { consentVersion: user.consentVersion },
    });
    return this.snapshot(userId);
  }

  async listPantry(userId: string): Promise<PantryView[]> {
    await this.requireActiveUser(userId);
    const rows = await this.db.userPantryItem.findMany({
      where: { userId },
      include: { ingredient: { select: { id: true, nameRu: true } } },
      orderBy: { addedAt: 'asc' },
    });
    const now = Date.now();
    return rows.map((row) => ({
      id: row.id,
      ingredientId: row.ingredientId,
      ingredientNameRu: row.ingredient.nameRu,
      quantityGrams: row.quantityGrams,
      expiryDate: isoDate(row.expiryDate),
      isExpired: row.expiryDate ? row.expiryDate.getTime() < now : false,
      addedAt: row.addedAt.toISOString(),
    }));
  }

  async addPantry(userId: string, input: PantryItemInput): Promise<PantryView> {
    await this.requireActiveUser(userId);
    const ingredient = await this.db.ingredient.findUnique({ where: { id: input.ingredientId } });
    if (!ingredient) throw notFound(`Ингредиент не найден: ${input.ingredientId}`);

    const expiryDate = input.expiryDate ? dateFromIso(input.expiryDate) : null;
    if (expiryDate && expiryDate.getTime() < Date.now()) {
      throw badRequest('Срок годности уже прошёл — такой продукт нельзя учитывать как доступный');
    }

    // Повторное добавление того же ингредиента суммирует количество.
    const existing = await this.db.userPantryItem.findFirst({ where: { userId, ingredientId: input.ingredientId } });
    const row = existing
      ? await this.db.userPantryItem.update({
          where: { id: existing.id },
          data: {
            quantityGrams: Math.min(100_000, existing.quantityGrams + input.quantityGrams),
            expiryDate: expiryDate ?? existing.expiryDate,
          },
          include: { ingredient: { select: { id: true, nameRu: true } } },
        })
      : await this.db.userPantryItem.create({
          data: { userId, ingredientId: input.ingredientId, quantityGrams: input.quantityGrams, expiryDate },
          include: { ingredient: { select: { id: true, nameRu: true } } },
        });

    return {
      id: row.id,
      ingredientId: row.ingredientId,
      ingredientNameRu: row.ingredient.nameRu,
      quantityGrams: row.quantityGrams,
      expiryDate: isoDate(row.expiryDate),
      isExpired: row.expiryDate ? row.expiryDate.getTime() < Date.now() : false,
      addedAt: row.addedAt.toISOString(),
    };
  }

  async updatePantry(userId: string, id: string, input: PantryUpdateInput): Promise<PantryView> {
    await this.requireActiveUser(userId);
    const existing = await this.db.userPantryItem.findFirst({ where: { id, userId } });
    if (!existing) throw notFound('Позиция кладовой не найдена');

    const data: { quantityGrams?: number; expiryDate?: Date | null } = {};
    if (input.quantityGrams !== undefined) data.quantityGrams = input.quantityGrams;
    if (input.expiryDate !== undefined) data.expiryDate = dateFromIso(input.expiryDate);

    const row = await this.db.userPantryItem.update({
      where: { id },
      data,
      include: { ingredient: { select: { id: true, nameRu: true } } },
    });

    if (row.quantityGrams === 0) {
      await this.db.userPantryItem.delete({ where: { id } });
      return {
        id: row.id,
        ingredientId: row.ingredientId,
        ingredientNameRu: row.ingredient.nameRu,
        quantityGrams: 0,
        expiryDate: isoDate(row.expiryDate),
        isExpired: false,
        addedAt: row.addedAt.toISOString(),
      };
    }

    return {
      id: row.id,
      ingredientId: row.ingredientId,
      ingredientNameRu: row.ingredient.nameRu,
      quantityGrams: row.quantityGrams,
      expiryDate: isoDate(row.expiryDate),
      isExpired: row.expiryDate ? row.expiryDate.getTime() < Date.now() : false,
      addedAt: row.addedAt.toISOString(),
    };
  }

  async removePantry(userId: string, id: string): Promise<{ removed: true }> {
    await this.requireActiveUser(userId);
    const existing = await this.db.userPantryItem.findFirst({ where: { id, userId } });
    if (!existing) throw notFound('Позиция кладовой не найдена');
    await this.db.userPantryItem.delete({ where: { id } });
    return { removed: true };
  }

  async restrictionsTargetCodes(userId: string): Promise<string[]> {
    const rows = await this.db.userDietaryRestriction.findMany({
      where: { userId },
      include: { restriction: true },
    });
    return [...new Set(rows.map((row) => row.restriction.kind))];
  }

  /** GDPR-выгрузка: все данные пользователя одним документом. */
  async exportData(userId: string): Promise<Record<string, unknown>> {
    const user = await this.requireActiveUser(userId);
    const [
      profile,
      preferences,
      allergens,
      restrictions,
      personalExclusions,
      ingredientPreferences,
      pantry,
      favourites,
      excludedRecipes,
      mealPlans,
      baskets,
      shoppingLists,
      notifications,
      consents,
      telegram,
      sessions,
    ] = await Promise.all([
      this.db.userProfile.findUnique({ where: { userId } }),
      this.db.userPreferences.findUnique({ where: { userId } }),
      this.db.userAllergen.findMany({ where: { userId }, include: { allergen: true } }),
      this.db.userDietaryRestriction.findMany({ where: { userId }, include: { restriction: true } }),
      this.db.userPersonalExclusion.findMany({ where: { userId } }),
      this.db.userIngredientPreference.findMany({
        where: { userId },
        include: { ingredient: { select: { nameRu: true } } },
      }),
      this.db.userPantryItem.findMany({ where: { userId }, include: { ingredient: { select: { nameRu: true } } } }),
      this.db.recipeFavourite.findMany({ where: { userId } }),
      this.db.recipeExclusion.findMany({ where: { userId } }),
      this.db.mealPlan.findMany({ where: { userId }, include: { days: true, meals: true } }),
      this.db.shoppingBasket.findMany({ where: { userId }, include: { items: true, stores: true } }),
      this.db.shoppingList.findMany({ where: { userId }, include: { items: true } }),
      this.db.notification.findMany({ where: { userId } }),
      this.db.consentRecord.findMany({ where: { userId } }),
      this.db.telegramAccount.findUnique({ where: { userId } }),
      this.db.session.findMany({
        where: { userId },
        select: { id: true, createdAt: true, expiresAt: true, revokedAt: true, userAgent: true },
      }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      purposes: PRIVACY.purposes,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        timezone: user.timezone,
        locale: user.locale,
        createdAt: user.createdAt.toISOString(),
        consentVersion: user.consentVersion,
      },
      profile,
      preferences,
      allergens,
      dietaryRestrictions: restrictions,
      personalExclusions,
      ingredientPreferences,
      pantry,
      favouriteRecipes: favourites,
      excludedRecipes,
      mealPlans,
      baskets,
      shoppingLists,
      notifications,
      consents,
      telegram,
      sessions,
    };
  }

  /** Удаление аккаунта: soft-delete + отзыв сессий. Каскады Prisma удаляют данные позже. */
  async deleteAccount(userId: string, meta: RequestMeta): Promise<{ deleted: true }> {
    const user = await this.requireActiveUser(userId);
    const now = new Date();
    await this.db.user.update({
      where: { id: userId },
      data: { deletedAt: now, status: 'DELETED', passwordHash: `deleted$${user.id}`, emailNormalized: `deleted+${user.id}@invalid.local` },
    });
    await this.sessions.revokeAllForUser(userId);
    await this.audit.record({
      actorUserId: userId,
      action: 'users.account.delete',
      entity: 'user',
      entityId: userId,
      meta: { ip: meta.ip ? 'hashed' : null },
    });
    return { deleted: true };
  }

  async updateDisplayName(userId: string, displayName: string): Promise<{ displayName: string }> {
    await this.requireActiveUser(userId);
    const trimmed = displayName.trim();
    if (trimmed.length < 2) throw badRequest('Имя должно быть не короче 2 символов');
    await this.db.user.update({ where: { id: userId }, data: { displayName: trimmed } });
    return { displayName: trimmed };
  }

  private async restrictionsView(userId: string) {
    const [allergens, restrictions] = await Promise.all([
      this.db.userAllergen.findMany({ where: { userId }, include: { allergen: true } }),
      this.db.userDietaryRestriction.findMany({ where: { userId }, include: { restriction: true } }),
    ]);
    return {
      allergens: allergens.map((row) => ({
        allergenId: row.allergenId,
        code: row.allergen.code,
        nameRu: row.allergen.nameRu,
        severity: row.severity,
        note: row.note,
      })),
      restrictions: restrictions.map((row) => ({
        restrictionId: row.restrictionId,
        code: row.restriction.code,
        nameRu: row.restriction.nameRu,
        kind: row.restriction.kind,
        isHard: row.restriction.isHard,
        note: row.note,
      })),
    };
  }

  private async assertIngredientsExist(...groups: string[][]): Promise<void> {
    const ids = new Set(groups.flat());
    if (ids.size === 0) return;
    const rows = await this.db.ingredient.findMany({ where: { id: { in: [...ids] } }, select: { id: true } });
    const known = new Set(rows.map((row) => row.id));
    const unknown = [...ids].filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw unprocessable(`Ингредиенты не найдены в справочнике: ${unknown.length} шт. Обновите список через GET /reference/ingredients`);
    }
  }

  async saveWeight(userId: string, weightKg: number): Promise<number> {
    await this.requireActiveUser(userId);
    const existing = await this.db.userProfile.findUnique({ where: { userId } });
    if (!existing) {
      throw badRequest('Профиль не заполнен: сначала укажите дату рождения и пол (шаг 1 онбординга)');
    }
    const now = new Date();
    const row = await this.db.userProfile.update({
      where: { userId },
      data: { weightKg, weightUpdatedAt: now },
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'users.weight.save',
      entity: 'user_profile',
      entityId: userId,
      meta: { weightKg },
    });
    return toFixed(row.weightKg, 2);
  }

  /**
   * Возвращает перечитанную строку предпочтений: ответы PUT /users/me/* должны
   * показывать тот шаг онбординга, который только что сохранён, а не предыдущий.
   */
  private async touchOnboardingStep(userId: string, step: number) {
    return this.db.userPreferences.upsert({
      where: { userId },
      create: { userId, onboardingStep: step },
      update: { onboardingStep: step },
    });
  }
}

