import { Inject, Injectable } from '@nestjs/common';
import { PLAN_DEFAULTS } from '@nutriweek/shared';
import { Prisma } from '../../generated/prisma/client.js';
import {
  buildPlan,
  filterRecipes,
  MEAL_SLOTS_BY_CATEGORY,
  type Lookups,
  type NutritionTarget,
  type PlanBuildResult,
  type UserContext,
} from '@nutriweek/domain';
import type { MealType } from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { AUDIT_SERVICE_TOKEN } from '../../common/audit/audit.service.js';
import type { AuditService } from '../../common/audit/audit.service.js';
import { badRequest, conflict, notFound, safetyBlocked } from '../../common/errors/app-error.js';
import { isoDate, num } from '../../common/mapping/numeric.js';
import { CATALOG_REPOSITORY_TOKEN } from '../catalog/catalog.repository.js';
import type { CatalogRepository } from '../catalog/catalog.repository.js';
import { NUTRITION_SERVICE_TOKEN } from '../nutrition/nutrition.service.js';
import type { NutritionService } from '../nutrition/nutrition.service.js';
import { USER_CONTEXT_SERVICE_TOKEN } from '../users/user-context.service.js';
import type { UserContextService } from '../users/user-context.service.js';

export const PLANNING_SERVICE_TOKEN = 'PLANNING_SERVICE';

export interface GeneratePlanInput {
  daysCount?: number;
  startDate?: string;
  householdSize?: number;
  weeklyBudgetKopecks?: number;
  retailerCodes?: string[];
  allowDemoCatalogFallback?: boolean;
  idempotencyKey?: string;
}

export interface PlannedMealView {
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

export interface PlanView {
  id: string;
  version: number;
  status: string;
  startDate: string | null;
  daysCount: number;
  householdSize: number;
  budgetKopecks: number;
  usesDemoCatalog: boolean;
  inputChecksum: string;
  generator: string;
  optimalGuaranteed: false;
  target: NutritionTarget | null;
  safetyNotices: string[];
  warnings: string[];
  nutrition: {
    perServing: { kcal: number; proteinG: number; fatG: number; carbsG: number };
    total: { kcal: number; proteinG: number; fatG: number; carbsG: number };
    /** Для aggregate-значения плана: servings = количество дней, perServing = среднее на день. */
    servings: number;
    exact: boolean;
    unknownShare: number;
  } | null;
  /** Доля целевой калорийности, которую покрывает план (1.0 = цель достигнута). */
  energyCoverage: number | null;
  /** Средние показатели на одного человека в сутки. */
  perPersonPerDay: { kcal: number; proteinG: number; fatG: number; carbsG: number } | null;
  cookMinutesPerDay: { dayIndex: number; minutes: number }[];
  days: { dayIndex: number; date: string | null; meals: PlannedMealView[] }[];
  rejectedCandidatesSample: { slot: string; dayIndex: number; recipeId: string; reason: string }[];
  decisionLogSample: { subjectType: string; subjectId: string; code: string; messageRu: string }[];
  createdAt: string | null;
}

@Injectable()
export class PlanningService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CATALOG_REPOSITORY_TOKEN) private readonly catalog: CatalogRepository,
    @Inject(USER_CONTEXT_SERVICE_TOKEN) private readonly userContext: UserContextService,
    @Inject(NUTRITION_SERVICE_TOKEN) private readonly nutrition: NutritionService,
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditService,
  ) {}

  /**
   * Генерация рациона. Детерминированно: те же входные данные и тот же день
   * дают тот же план (хэш входных параметров сохраняется в inputChecksum).
   */
  async generate(userId: string, input: GeneratePlanInput): Promise<PlanView> {
    const existing = await this.findByIdempotencyKey(userId, input.idempotencyKey);
    if (existing) return existing;

    const daysCount = input.daysCount ?? PLAN_DEFAULTS.daysCount;
    if (daysCount < 1 || daysCount > 14) {
      throw badRequest('Дней в рационе должно быть от 1 до 14');
    }

    const base = await this.userContext.build(userId);
    const retailerCodes = await this.userContext.retailerCodesFor(userId, input.retailerCodes);
    const startDate = this.userContext.resolveStartDate(input.startDate);

    const user: UserContext = {
      ...base,
      retailerCodes,
      householdSize: input.householdSize ?? base.householdSize,
      weeklyBudgetKopecks: input.weeklyBudgetKopecks ?? base.weeklyBudgetKopecks,
    };

    const evaluated = this.nutrition.evaluate(user.profile, user.goals);
    if (!evaluated.allowed) {
      throw safetyBlocked(
        'Персональные ориентиры рассчитать нельзя, поэтому рацион не строится',
        { blockedReasons: evaluated.blockedReasons, notices: evaluated.notices },
      );
    }

    const unitsById = await this.catalog.loadUnits();
    const recipes = await this.catalog.loadRecipes({ publishedOnly: true });
    const ingredientIds = new Set<string>();
    for (const recipe of recipes) for (const ri of recipe.ingredients) ingredientIds.add(ri.ingredientId);
    const ingredientsById = await this.catalog.loadIngredients([...ingredientIds]);
    const lookups: Lookups = { unitsById, ingredientsById };

    const filtered = filterRecipes(recipes, ingredientsById, user);
    if (filtered.accepted.length === 0) {
      throw conflict(
        'Не нашлось рецептов под ваши ограничения',
        { rejectedCount: filtered.rejected.length, samples: filtered.rejected.slice(0, 10).map((r) => ({ titleRu: r.recipe.titleRu, reason: r.detail })) },
      );
    }

    const target: NutritionTarget | null = evaluated;
    const draft: PlanBuildResult = buildPlan({
      user,
      recipes: filtered.accepted,
      lookups,
      target,
      startDate,
      daysCount,
    });

    const planId = await this.persistPlan({
      userId,
      user,
      draft,
      target,
      daysCount,
      startDate,
      retailerCodes,
      rejectedCount: filtered.rejected.length,
      idempotencyKey: input.idempotencyKey,
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'plan.generate',
      entity: 'MealPlan',
      entityId: planId,
      meta: { daysCount, recipes: draft.meals.length, checksum: draft.inputChecksum },
    });

    return this.view(planId);
  }

  async current(userId: string): Promise<PlanView | null> {
    const row = await this.db.mealPlan.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: [{ version: 'desc' }],
      select: { id: true },
    });
    if (!row) return null;
    return this.view(row.id);
  }

  async view(planId: string): Promise<PlanView> {
    const plan = await this.db.mealPlan.findUnique({
      where: { id: planId },
      include: {
        days: { orderBy: { dayIndex: 'asc' }, include: { meals: { include: { recipe: true }, orderBy: [{ mealType: 'asc' }, { id: 'asc' }] } } },
      },
    });
    if (!plan) throw notFound('Рацион не найден');

    const meta = (plan.optimizationMeta ?? {}) as Record<string, unknown>;
    const recipeIds = [...new Set(plan.days.flatMap((day) => day.meals.map((meal) => meal.recipeId)))];
    const minutesById = new Map<string, number>();
    if (recipeIds.length > 0) {
      const recipes = await this.db.recipe.findMany({ where: { id: { in: recipeIds } } });
      for (const recipe of recipes) {
        minutesById.set(recipe.id, recipe.prepMinutes + recipe.cookMinutes);
      }
    }

    return {
      id: plan.id,
      version: plan.version,
      status: plan.status,
      startDate: isoDate(plan.startDate),
      daysCount: plan.daysCount,
      householdSize: plan.householdSize,
      budgetKopecks: plan.budgetKopecks,
      usesDemoCatalog: plan.usesDemoCatalog,
      inputChecksum: plan.inputChecksum,
      generator: typeof meta.generator === 'string' ? meta.generator : 'sequential-deterministic-v1',
      optimalGuaranteed: false,
      target: (plan.nutritionTarget as PlanView['target']) ?? null,
      safetyNotices: (plan.safetyNotices as string[]) ?? [],
      warnings: Array.isArray(meta.warnings) ? (meta.warnings as string[]) : [],
      nutrition: (meta.nutrition as PlanView['nutrition']) ?? null,
      energyCoverage: typeof meta.energyCoverage === 'number' ? (meta.energyCoverage as number) : null,
      perPersonPerDay: (meta.perPersonPerDay as PlanView['perPersonPerDay']) ?? null,
      cookMinutesPerDay: Array.isArray(meta.cookMinutesPerDay)
        ? (meta.cookMinutesPerDay as { dayIndex: number; minutes: number }[])
        : plan.days.map((day) => ({
            dayIndex: day.dayIndex,
            minutes: day.meals.reduce((sum, meal) => sum + num(minutesById.get(meal.recipeId), 0), 0),
          })),
      days: plan.days.map((day) => ({
        dayIndex: day.dayIndex,
        date: isoDate(day.date),
        meals: day.meals.map((meal) => ({
          id: meal.id,
          mealType: meal.mealType,
          servings: meal.servings,
          isManual: meal.isManual,
          excludeReason: meal.excludeReason,
          minutes: num(minutesById.get(meal.recipeId), 0),
          recipe: {
            id: meal.recipe.id,
            slug: meal.recipe.slug,
            titleRu: meal.recipe.titleRu,
            category: meal.recipe.category,
            cuisine: meal.recipe.cuisine,
            difficulty: meal.recipe.difficulty,
            cookMinutes: meal.recipe.cookMinutes,
            prepMinutes: meal.recipe.prepMinutes,
            servingsDefault: meal.recipe.servingsDefault,
            isVegetarian: meal.recipe.isVegetarian,
            isVegan: meal.recipe.isVegan,
          },
        })),
      })),
      rejectedCandidatesSample: Array.isArray(meta.rejectedCandidatesSample)
        ? (meta.rejectedCandidatesSample as PlanView['rejectedCandidatesSample'])
        : [],
      decisionLogSample: Array.isArray(meta.decisionLogSample)
        ? (meta.decisionLogSample as PlanView['decisionLogSample'])
        : [],
      createdAt: plan.createdAt ? plan.createdAt.toISOString() : null,
    };
  }

  async assertOwned(userId: string, planId: string) {
    const plan = await this.db.mealPlan.findUnique({ where: { id: planId } });
    if (!plan || plan.userId !== userId) throw notFound('Рацион не найден');
    return plan;
  }

  /** Ручная замена блюда: проверяем, что рецепт вообще допустим для пользователя. */
  async replaceMeal(userId: string, mealId: string, recipeId: string) {
    const meal = await this.db.plannedMeal.findUnique({ where: { id: mealId }, include: { mealPlan: true } });
    if (!meal || meal.mealPlan.userId !== userId) throw notFound('Приём пищи не найден');
    await this.assertOwned(userId, meal.mealPlanId);

    const recipe = await this.db.recipe.findUnique({ where: { id: recipeId } });
    if (!recipe || !recipe.isPublished) throw notFound('Рецепт не найден');

    const base = await this.userContext.build(userId);
    const recipes = await this.catalog.loadRecipes({ ids: [recipeId], publishedOnly: true });
    if (recipes.length === 0) throw notFound('Рецепт не найден');
    const ingredientIds = recipes[0]!.ingredients.map((ri) => ri.ingredientId);
    const ingredientsById = await this.catalog.loadIngredients(ingredientIds);
    const filtered = filterRecipes(recipes, ingredientsById, base);
    if (filtered.accepted.length === 0) {
      const reason = filtered.rejected[0];
      throw conflict(
        reason ? `Рецепт не подходит: ${reason.detail}` : 'Рецепт не подходит под ваши ограничения',
      );
    }

    const updated = await this.db.plannedMeal.update({
      where: { id: mealId },
      data: { recipeId, isManual: true, manualAt: new Date(), excludeReason: null },
    });

    await this.markBasketStale(meal.mealPlanId);
    await this.audit.record({
      actorUserId: userId,
      action: 'plan.meal.replace',
      entity: 'PlannedMeal',
      entityId: mealId,
      meta: { recipeId, titleRu: recipe.titleRu },
    });

    return { id: updated.id, recipeId, titleRu: recipe.titleRu, isManual: true };
  }

  /**
   * Рецепты, доступные как замена блюда: только те, что проходят фильтры пользователя
   * (ограничения, нелюбимые ингредиенты, допустимая сложность), относятся к тому же
   * приёму пищи и не являются текущим блюдом. Неудобные рецепты со списком причин
   * в выдачу не попадают намеренно: пользователь выбирает из реально доступного.
   */
  async mealAlternatives(userId: string, mealId: string, limit = 12) {
    const meal = await this.db.plannedMeal.findUnique({ where: { id: mealId }, include: { mealPlan: true } });
    if (!meal || meal.mealPlan.userId !== userId) throw notFound('Приём пищи не найден');
    await this.assertOwned(userId, meal.mealPlanId);

    const base = await this.userContext.build(userId);
    const recipes = await this.catalog.loadRecipes({ publishedOnly: true });
    const ingredientIds = [...new Set(recipes.flatMap((recipe) => recipe.ingredients.map((ri) => ri.ingredientId)))];
    const ingredientsById = await this.catalog.loadIngredients(ingredientIds);
    const filtered = filterRecipes(recipes, ingredientsById, base);

    const candidates = filtered.accepted.filter(
      (recipe) => recipe.id !== meal.recipeId && MEAL_SLOTS_BY_CATEGORY[recipe.category].includes(meal.mealType as MealType),
    );

    return candidates.slice(0, limit).map((recipe) => ({
      id: recipe.id,
      titleRu: recipe.titleRu,
      category: recipe.category,
      difficulty: recipe.difficulty,
      cookMinutes: recipe.cookMinutes,
      imageKey: recipe.imageKey,
    }));
  }

  async setServings(userId: string, mealId: string, servings: number) {
    const meal = await this.db.plannedMeal.findUnique({ where: { id: mealId }, include: { mealPlan: true } });
    if (!meal || meal.mealPlan.userId !== userId) throw notFound('Приём пищи не найден');
    if (servings < 1 || servings > 12) throw badRequest('Порций должно быть от 1 до 12');

    const updated = await this.db.plannedMeal.update({ where: { id: mealId }, data: { servings } });
    await this.markBasketStale(meal.mealPlanId);
    return { id: updated.id, servings };
  }

  async excludeMeal(userId: string, mealId: string, reason: string | null) {
    const meal = await this.db.plannedMeal.findUnique({ where: { id: mealId }, include: { mealPlan: true } });
    if (!meal || meal.mealPlan.userId !== userId) throw notFound('Приём пищи не найден');

    await this.db.plannedMeal.delete({ where: { id: mealId } });
    await this.db.recipeExclusion.upsert({
      where: { userId_recipeId: { userId, recipeId: meal.recipeId } },
      create: { userId, recipeId: meal.recipeId, reason },
      update: { reason },
    });
    await this.markBasketStale(meal.mealPlanId);
    await this.audit.record({
      actorUserId: userId,
      action: 'plan.meal.exclude',
      entity: 'PlannedMeal',
      entityId: mealId,
      meta: { recipeId: meal.recipeId, reason },
    });
    return { removed: true as const, recipeId: meal.recipeId };
  }

  /** Замена ингредиента в блюде: помечаем замену, пересчёт спроса учитывает её в корзине. */
  async substituteIngredient(userId: string, mealId: string, recipeIngredientId: string, ingredientId: string, note: string | null) {
    const meal = await this.db.plannedMeal.findUnique({ where: { id: mealId }, include: { mealPlan: true } });
    if (!meal || meal.mealPlan.userId !== userId) throw notFound('Приём пищи не найден');

    const ingredient = await this.db.ingredient.findUnique({ where: { id: ingredientId } });
    if (!ingredient) throw notFound('Продукт-замена не найден в справочнике');

    const recipeIngredient = await this.db.recipeIngredient.findUnique({ where: { id: recipeIngredientId } });
    if (!recipeIngredient || recipeIngredient.recipeId !== meal.recipeId) {
      throw badRequest('Этого ингредиента нет в выбранном блюде');
    }

    const base = await this.userContext.build(userId);
    const blocked = new Set(base.allergens.map((allergen) => allergen.code));
    if (blocked.size > 0) {
      const allergens = await this.db.ingredientAllergen.findMany({
        where: { ingredientId: ingredient.id, isPossibleTrace: false },
        include: { allergen: { select: { code: true } } },
      });
      const hit = allergens.find((row) => blocked.has(row.allergen.code));
      if (hit) throw safetyBlocked(`Замена не подходит: в продукте есть аллерген ${hit.allergen.code}`);
    }

    const created = await this.db.mealSubstitution.create({
      data: { plannedMealId: mealId, recipeIngredientId, ingredientId: ingredient.id, note },
    });
    await this.markBasketStale(meal.mealPlanId);
    return { id: created.id, ingredientId: ingredient.id, nameRu: ingredient.nameRu };
  }

  async archive(userId: string, planId: string) {
    const plan = await this.assertOwned(userId, planId);
    await this.db.mealPlan.update({ where: { id: plan.id }, data: { status: 'ARCHIVED', archivedAt: new Date() } });
    return { archived: true as const };
  }

  private async markBasketStale(mealPlanId: string): Promise<void> {
    await this.db.shoppingBasket.updateMany({ where: { mealPlanId }, data: { status: 'STALE' } });
  }

  private async findByIdempotencyKey(userId: string, key: string | undefined): Promise<PlanView | null> {
    if (!key) return null;
    const rows = await this.db.mealPlan.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, optimizationMeta: true },
    });
    for (const row of rows) {
      const meta = row.optimizationMeta as { idempotencyKey?: string } | null;
      if (meta && meta.idempotencyKey === key) return this.view(row.id);
    }
    return null;
  }

  private async persistPlan(args: {
    userId: string;
    user: UserContext;
    draft: PlanBuildResult;
    target: NutritionTarget;
    daysCount: number;
    startDate: Date;
    retailerCodes: string[];
    rejectedCount: number;
    idempotencyKey?: string;
  }): Promise<string> {
    const lastVersion = await this.db.mealPlan.aggregate({
      where: { userId: args.userId },
      _max: { version: true },
    });

    const minutesByDay = new Map<number, number>();
    for (const entry of args.draft.totalCookMinutesPerDay) minutesByDay.set(entry.dayIndex, entry.minutes);

    const created = await this.db.mealPlan.create({
      data: {
        userId: args.userId,
        version: (lastVersion._max.version ?? 0) + 1,
        status: 'ACTIVE',
        startDate: args.startDate,
        daysCount: args.daysCount,
        householdSize: args.user.householdSize,
        budgetKopecks: args.user.weeklyBudgetKopecks,
        usesDemoCatalog: false,
        inputChecksum: args.draft.inputChecksum,
        nutritionTarget: args.target as unknown as Prisma.InputJsonValue,
        safetyNotices: args.target.notices,
        optimizationMeta: {
          generator: 'sequential-deterministic-v1',
          idempotencyKey: args.idempotencyKey,
          retailerCodes: args.retailerCodes,
          warnings: args.draft.warnings,
          nutrition: args.draft.nutrition,
          energyCoverage: args.draft.energyCoverage ?? null,
          perPersonPerDay: args.draft.perPersonPerDay ?? null,
          cookMinutesPerDay: [...minutesByDay.entries()].map(([dayIndex, minutes]) => ({ dayIndex, minutes })),
          rejectedCandidatesCount: args.rejectedCount,
          rejectedCandidatesSample: args.draft.rejectedCandidates.slice(0, 12).map((entry) => ({
            slot: entry.slot,
            dayIndex: entry.dayIndex,
            recipeId: entry.recipeId,
            reason: entry.reason,
          })),
          decisionLogSample: args.draft.decisionLog.slice(0, 20).map((record) => ({
            subjectType: record.subjectType,
            subjectId: record.subjectId,
            code: record.code,
            messageRu: record.messageRu,
          })),
          usedRecipesCount: args.draft.usedRecipesCount,
          generatedAt: new Date().toISOString(),
        } as unknown as Prisma.InputJsonValue,
        days: {
          create: Array.from({ length: args.daysCount }, (_, dayIndex) => ({
            dayIndex,
            date: new Date(args.startDate.getTime() + dayIndex * 86_400_000),
          })),
        },
      },
      select: { id: true },
    });

    const days = await this.db.mealPlanDay.findMany({
      where: { mealPlanId: created.id },
      select: { id: true, dayIndex: true },
    });
    const dayIdByIndex = new Map(days.map((day) => [day.dayIndex, day.id]));
    await this.db.plannedMeal.createMany({
      data: args.draft.meals.map((meal) => ({
        mealPlanId: created.id,
        dayId: dayIdByIndex.get(meal.dayIndex) ?? days[0]!.id,
        recipeId: meal.recipeId,
        mealType: meal.mealType,
        servings: meal.servings,
        isManual: false,
      })),
    });

    await this.db.mealPlan.updateMany({
      where: { userId: args.userId, status: 'ACTIVE', id: { not: created.id } },
      data: { status: 'ARCHIVED', archivedAt: new Date() },
    });

    return created.id;
  }
}
