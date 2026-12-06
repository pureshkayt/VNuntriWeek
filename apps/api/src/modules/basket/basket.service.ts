import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import {
  buildBasket,
  type BasketDraft,
  type BasketEngineResult,
  type IngredientView,
  type Lookups,
  type PlanDraft,
  type RecipeView,
  type StoreTerms,
  type UserContext,
} from '@nutriweek/domain';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { AUDIT_SERVICE_TOKEN } from '../../common/audit/audit.service.js';
import type { AuditService } from '../../common/audit/audit.service.js';
import { conflict, notFound } from '../../common/errors/app-error.js';
import { CATALOG_REPOSITORY_TOKEN } from '../catalog/catalog.repository.js';
import type { CatalogRepository } from '../catalog/catalog.repository.js';
import { USER_CONTEXT_SERVICE_TOKEN } from '../users/user-context.service.js';
import type { UserContextService } from '../users/user-context.service.js';

export const BASKET_SERVICE_TOKEN = 'BASKET_SERVICE';

export interface ComputeBasketInput {
  weeklyBudgetKopecks?: number;
  maxStoreCount?: number;
  retailerCodes?: string[];
}

export interface BasketItemView {
  id: string;
  productId: string;
  titleRu: string;
  ingredientNameRu: string | null;
  retailerCode: string | null;
  retailerNameRu: string | null;
  packages: number;
  packageHint: string;
  unitPriceKopecks: number;
  lineTotalKopecks: number;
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
  alternatives: { productId: string; titleRu: string; retailerNameRu: string; lineTotalKopecks: number; deltaKopecks: number; reasonRu: string }[];
}

export interface BasketView {
  id: string;
  mealPlanId: string;
  status: string;
  totalKopecks: number;
  productsKopecks: number;
  deliveryKopecks: number;
  budgetKopecks: number;
  withinBudget: boolean;
  isFeasible: boolean;
  lowerBoundKopecks: number;
  optimalGuaranteed: false;
  usesDemoCatalog: boolean;
  computedAt: string | null;
  stores: { retailerCode: string | null; retailerNameRu: string; itemCount: number; subtotalKopecks: number; deliveryKopecks: number; minOrderKopecks: number | null; minOrderMet: boolean }[];
  items: BasketItemView[];
  unmetDemands: { ingredientNameRu: string; shortfallGrams: number }[];
  remediations: { kind: string; messageRu: string; savingKopecks: number; subjectType: string; subjectId: string }[];
  warnings: string[];
  priceFreshness: { staleCount: number; oldestFetchedAt: string | null; newestFetchedAt: string | null };
  shoppingListId: string | null;
}

@Injectable()
export class BasketService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CATALOG_REPOSITORY_TOKEN) private readonly catalog: CatalogRepository,
    @Inject(USER_CONTEXT_SERVICE_TOKEN) private readonly userContext: UserContextService,
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditService,
  ) {}

  /**
   * Пересчёт корзины по рациону. Использует только реальные цены из БД:
   * товар без актуальной цены не подставляется «примерным» значением,
   * а возвращается как неудовлетворённый спрос с объяснением.
   */
  async compute(userId: string, mealPlanId: string, input: ComputeBasketInput): Promise<BasketView> {
    const planRow = await this.db.mealPlan.findUnique({
      where: { id: mealPlanId },
      include: {
        days: { orderBy: { dayIndex: 'asc' }, include: { meals: { include: { recipe: true, substitutions: true } } } },
      },
    });
    if (!planRow || planRow.userId !== userId) throw notFound('Рацион не найден');
    if (planRow.status === 'ARCHIVED') throw conflict('Архивный рацион нельзя пересчитать');

    const base = await this.userContext.build(userId);
    const retailerCodes = await this.userContext.retailerCodesFor(userId, input.retailerCodes);
    const [storeIds, city] = await Promise.all([this.userContext.storeIdsFor(userId), this.userContext.cityFor(userId)]);
    if (retailerCodes.length === 0) {
      throw conflict('Не выбрана ни одна доступная сеть: цены брать не из чего', {
        hint: 'Выберите сеть в настройках или импортируйте прайс (POST /catalog/import).',
      });
    }

    const user: UserContext = {
      ...base,
      retailerCodes,
      weeklyBudgetKopecks: input.weeklyBudgetKopecks ?? planRow.budgetKopecks,
    };

    const unitsById = await this.catalog.loadUnits();
    const meals = planRow.days.flatMap((day) => day.meals.map((meal) => ({ meal, dayIndex: day.dayIndex })));
    if (meals.length === 0) throw conflict('В рационе нет блюд — считать корзину нечего');

    // Блюда с ручными заменами получают копию рецептуры: спрос и КБЖУ считаются по заменённому продукту.
    const recipesById = new Map<string, RecipeView>();
    const draftMeals: PlanDraft['meals'] = [];
    const ingredientIds = new Set<string>();

    for (const { meal, dayIndex } of meals) {
      const loaded = await this.catalog.loadRecipes({ ids: [meal.recipeId] });
      const recipeView = loaded[0];
      if (!recipeView) continue;

      const substitutions = meal.substitutions;
      const key = substitutions.length > 0 ? `${recipeView.id}#${meal.id}` : recipeView.id;

      if (!recipesById.has(key)) {
        const clone: RecipeView = substitutions.length === 0 ? recipeView : this.applySubstitutions(recipeView, substitutions);
        recipesById.set(key, clone);
        for (const line of clone.ingredients) ingredientIds.add(line.ingredientId);
      }
      draftMeals.push({ dayIndex, mealType: meal.mealType, recipeId: key, servings: meal.servings, manual: meal.isManual });
    }

    const ingredientsById = await this.catalog.loadIngredients([...ingredientIds]);
    const lookups: Lookups = { unitsById, ingredientsById };

    const { candidates, unpricedIngredients } = await this.catalog.loadCandidates([...ingredientIds], retailerCodes, storeIds, city);
    const termsByRetailerCode = await this.catalog.loadRetailerTerms(retailerCodes);

    const planDraft: PlanDraft = {
      daysCount: planRow.daysCount,
      householdSize: planRow.householdSize,
      startDate: planRow.startDate,
      meals: draftMeals,
      nutrition: null,
      totalCookMinutesPerDay: [],
      decisionLog: [],
      warnings: [],
      inputChecksum: planRow.inputChecksum,
    };

    const now = new Date();
    let result: BasketEngineResult;
    try {
      result = buildBasket({
        plan: planDraft,
        recipesById,
        ingredientsById,
        lookups,
        user,
        candidatesByIngredient: candidates,
        termsByRetailerCode,
        now,
        budgetKopecks: user.weeklyBudgetKopecks,
        maxStoreCount: input.maxStoreCount,
      });
    } catch (error) {
      throw conflict(
        'Корзину нельзя рассчитать по доступным ценам',
        { reason: error instanceof Error ? error.message : String(error) },
      );
    }

    const warnings = [...result.warnings];
    for (const ingredientId of unpricedIngredients) {
      const name = ingredientsById.get(ingredientId)?.nameRu ?? ingredientId;
      warnings.push(`Нет актуальной цены для «${name}» в выбранных сетях — позиция не включена в корзину.`);
    }

    const basket = result.basket;
    if (basket.items.length && (!user.allowMultiStore || input.maxStoreCount === 1)) {
      const id = basket.items[0]?.storeId;
      const point = id ? await this.db.retailerStore.findUnique({ where: { id }, select: { nameRu:true, address:true, city:true } }) : null;
      warnings.push(point ? `Место покупки: ${[point.nameRu, point.city, point.address].filter(Boolean).join(', ')}.`
        : 'Расчёт по витрине одной сети. Наличие и цены в конкретном филиале могут отличаться.');
    }
    const isFeasible = basket.withinBudget && basket.unmetDemands.length === 0;
    const nameById = new Map<string, string>();
    for (const item of basket.items) nameById.set(item.productId, item.ingredientNameRu);

    const saved = await this.persist({
      userId,
      mealPlanId,
      basket,
      isFeasible,
      warnings,
      nameById,
      ingredientsById,
      termsByRetailerCode,
      maxStoreCount: input.maxStoreCount ?? null,
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'basket.compute',
      entity: 'ShoppingBasket',
      entityId: saved.basketId,
      meta: { mealPlanId, totalKopecks: basket.totalKopecks, items: basket.items.length, feasible: isFeasible },
    });

    return {
      id: saved.basketId,
      mealPlanId,
      status: saved.status,
      totalKopecks: basket.totalKopecks,
      productsKopecks: basket.productsKopecks,
      deliveryKopecks: basket.deliveryKopecks,
      budgetKopecks: basket.budgetKopecks,
      withinBudget: basket.withinBudget,
      isFeasible,
      lowerBoundKopecks: basket.lowerBoundKopecks,
      optimalGuaranteed: false,
      usesDemoCatalog: basket.usesDemoCatalog,
      computedAt: now.toISOString(),
      stores: basket.stores.map((store) => ({
        retailerCode: store.retailerCode,
        retailerNameRu: store.retailerNameRu,
        itemCount: store.itemCount,
        subtotalKopecks: store.subtotalKopecks,
        deliveryKopecks: store.deliveryKopecks,
        minOrderKopecks: store.minOrderKopecks,
        minOrderMet: store.minOrderMet,
      })),
      items: saved.items,
      unmetDemands: basket.unmetDemands.map((entry) => ({
        ingredientNameRu: ingredientsById.get(entry.ingredientId)?.nameRu ?? entry.ingredientNameRu,
        shortfallGrams: entry.shortfallGrams,
      })),
      remediations: basket.remediations.map((entry) => ({
        kind: entry.kind,
        messageRu: entry.messageRu,
        savingKopecks: entry.savingKopecks,
        subjectType: entry.subjectType,
        subjectId: entry.subjectId,
      })),
      warnings,
      priceFreshness: this.priceFreshness(basket),
      shoppingListId: saved.listId,
    };
  }

  async latest(userId: string, mealPlanId: string): Promise<BasketView | null> {
    const row = await this.db.shoppingBasket.findFirst({
      where: { userId, mealPlanId },
      orderBy: { computedAt: 'desc' },
      select: { id: true },
    });
    if (!row) return null;
    return this.view(row.id, userId);
  }

  async view(basketId: string, userId: string): Promise<BasketView> {
    const row = await this.db.shoppingBasket.findUnique({
      where: { id: basketId },
      include: {
        items: { include: { product: { include: { retailer: true, unit: true } } } },
        stores: { orderBy: { subtotalKopecks: 'desc' } },
        lists: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true } },
      },
    });
    if (!row || row.userId !== userId) throw notFound('Корзина не найдена');

    const storeRetailerIds = [...new Set(row.stores.map((store) => store.retailerId))];
    const storeRetailers = await this.db.retailer.findMany({
      where: { id: { in: storeRetailerIds } },
      select: { id: true, code: true, nameRu: true },
    });
    const retailerById = new Map(storeRetailers.map((retailer) => [retailer.id, retailer]));

    const meta = (row.meta ?? {}) as {
      warnings?: string[];
      unmetDemands?: { ingredientNameRu: string; shortfallGrams: number }[];
      remediations?: BasketView['remediations'];
      lowerBoundKopecks?: number;
    };

    return {
      id: row.id,
      mealPlanId: row.mealPlanId,
      status: row.status,
      totalKopecks: row.totalKopecks,
      productsKopecks: row.productsKopecks,
      deliveryKopecks: row.deliveryKopecks,
      budgetKopecks: row.budgetKopecks,
      withinBudget: row.totalKopecks <= row.budgetKopecks,
      isFeasible: row.isFeasible,
      lowerBoundKopecks: typeof meta.lowerBoundKopecks === 'number' ? meta.lowerBoundKopecks : row.productsKopecks,
      optimalGuaranteed: false,
      usesDemoCatalog: row.usesDemoCatalog,
      computedAt: row.computedAt.toISOString(),
      stores: row.stores.map((store) => ({
        retailerCode: retailerById.get(store.retailerId)?.code ?? '',
        retailerNameRu: retailerById.get(store.retailerId)?.nameRu ?? 'Магазин',
        itemCount: store.itemCount,
        subtotalKopecks: store.subtotalKopecks,
        deliveryKopecks: store.deliveryKopecks,
        minOrderKopecks: store.minOrderKopecks,
        minOrderMet: store.minOrderMet,
      })),
      items: row.items.map((item) => {
        const reason = (item.reason ?? {}) as {
          ingredientNameRu?: string;
          priceFetchedAt?: string;
          priceStale?: boolean;
          sourceType?: string;
          availability?: string;
          availabilityConfirmed?: boolean;
          packageHint?: string;
          reasons?: { code: string; messageRu: string }[];
          alternatives?: BasketItemView['alternatives'];
        };
        return {
          id: item.id,
          productId: item.productId,
          titleRu: item.product.titleRu,
          ingredientNameRu: reason.ingredientNameRu ?? null,
          retailerCode: item.product.retailer.code,
          retailerNameRu: item.product.retailer.nameRu,
          packages: item.packages,
          packageHint: reason.packageHint ?? this.packageHint(item.product.packageGrams, item.product.packageMl, item.product.unit.nameRu),
          unitPriceKopecks: item.unitPriceKopecks,
          lineTotalKopecks: item.lineTotalKopecks,
          requiredGrams: item.requiredGrams,
          purchasedGrams: item.purchasedGrams,
          leftoverGrams: item.leftoverGrams,
          fromPantry: item.fromPantry,
          priceFetchedAt: reason.priceFetchedAt ?? null,
          priceStale: reason.priceStale ?? false,
          sourceType: reason.sourceType ?? item.product.sourceType,
          availability: reason.availability ?? 'UNKNOWN',
          availabilityConfirmed: reason.availabilityConfirmed ?? false,
          reasons: reason.reasons ?? [],
          alternatives: reason.alternatives ?? [],
        };
      }),
      unmetDemands: meta.unmetDemands ?? [],
      remediations: meta.remediations ?? [],
      warnings: meta.warnings ?? [],
      priceFreshness: {
        staleCount: row.items.filter((item) => ((item.reason as { priceStale?: boolean })?.priceStale ?? false)).length,
        oldestFetchedAt: null,
        newestFetchedAt: null,
      },
      shoppingListId: row.lists[0]?.id ?? null,
    };
  }

  private applySubstitutions(
    recipe: RecipeView,
    substitutions: { recipeIngredientId: string; ingredientId: string; note: string | null }[],
  ): RecipeView {
    const byLine = new Map(substitutions.map((entry) => [entry.recipeIngredientId, entry]));
    return {
      ...recipe,
      id: `${recipe.id}#sub${substitutions.length}`,
      // КБЖУ исходного блюда к заменённому составу уже не относится: считаем по ингредиентам.
      nutritionKnown: false,
      ingredients: recipe.ingredients.map((line) => {
        const substitution = byLine.get(line.id);
        if (!substitution) return line;
        return {
          ...line,
          id: `${line.id}#s`,
          ingredientId: substitution.ingredientId,
          note: substitution.note ?? `замена: ${line.note ?? 'по выбору пользователя'}`,
        };
      }),
    };
  }

  private async persist(args: {
    userId: string;
    mealPlanId: string;
    basket: BasketDraft;
    isFeasible: boolean;
    warnings: string[];
    nameById: Map<string, string>;
    ingredientsById: Map<string, IngredientView>;
    termsByRetailerCode: Map<string, StoreTerms>;
    maxStoreCount: number | null;
  }): Promise<{ basketId: string; status: string; items: BasketItemView[]; listId: string | null }> {
    await this.db.shoppingBasket.updateMany({
      where: { mealPlanId: args.mealPlanId, status: { in: ['COMPUTED', 'CONFIRMED'] } },
      data: { status: 'STALE' },
    });

    const usesDemo = args.basket.items.some((item) => item.sourceType === 'DEMO');
    const status = args.basket.withinBudget && args.basket.unmetDemands.length === 0 ? 'COMPUTED' : 'INFEASIBLE';

    const productMeta = await this.productMeta(args.basket.items.map((item) => item.productId));

    const created = await this.db.shoppingBasket.create({
      data: {
        mealPlanId: args.mealPlanId,
        userId: args.userId,
        status,
        totalKopecks: args.basket.totalKopecks,
        productsKopecks: args.basket.productsKopecks,
        deliveryKopecks: args.basket.deliveryKopecks,
        budgetKopecks: args.basket.budgetKopecks,
        isFeasible: args.isFeasible,
        usesDemoCatalog: usesDemo,
        computedAt: new Date(),
        meta: {
          lowerBoundKopecks: args.basket.lowerBoundKopecks,
          optimalGuaranteed: false,
          maxStoreCount: args.maxStoreCount,
          warnings: args.warnings,
          unmetDemands: args.basket.unmetDemands.map((entry) => ({
            ingredientId: entry.ingredientId,
            ingredientNameRu: args.ingredientsById.get(entry.ingredientId)?.nameRu ?? entry.ingredientNameRu,
            shortfallGrams: entry.shortfallGrams,
          })),
          remediations: args.basket.remediations,
          demands: args.basket.demands.map((demand) => ({
            ingredientId: demand.ingredientId,
            ingredientNameRu: demand.ingredientNameRu,
            requiredGrams: demand.requiredGrams,
            purchaseGrams: demand.purchaseGrams,
            shortfallGrams: demand.shortfallGrams,
          })),
          decisions: args.basket.decisions,
        } as unknown as Prisma.InputJsonValue,
        items: {
          create: args.basket.items.map((item) => ({
            productId: item.productId,
            retailerId: item.retailerId,
            storeId: item.storeId,
            packages: item.packages,
            unitPriceKopecks: item.unitPriceKopecks,
            lineTotalKopecks: item.lineTotalKopecks,
            requiredGrams: Math.round(item.requiredGrams),
            purchasedGrams: Math.round(item.purchasedGrams),
            leftoverGrams: Math.round(item.leftoverGrams),
            fromPantry: item.fromPantry,
            reason: {
              ingredientId: item.ingredientId,
              ingredientNameRu: item.ingredientNameRu,
              retailerCode: item.retailerCode,
              retailerNameRu: item.retailerNameRu,
              titleRu: item.titleRu,
              brand: item.brand,
              packageHint: this.packageHint(
                productMeta.get(item.productId)?.packageGrams ?? null,
                productMeta.get(item.productId)?.packageMl ?? null,
                productMeta.get(item.productId)?.unit?.nameRu ?? null,
              ),
              priceFetchedAt: item.priceFetchedAt.toISOString(),
              priceStale: item.priceStale,
              sourceType: item.sourceType,
              availability: item.availability,
              availabilityConfirmed: item.availabilityConfirmed,
              reasons: item.decisions.map((decision) => ({ code: decision.code, messageRu: decision.messageRu })),
              alternatives: item.alternatives.map((alternative) => ({
                productId: alternative.productId,
                titleRu: alternative.titleRu,
                retailerNameRu: alternative.retailerNameRu,
                lineTotalKopecks: alternative.lineTotalKopecks,
                deltaKopecks: alternative.deltaKopecks,
                reasonRu: alternative.reasonRu,
              })),
            },
          })),
        },
        stores: {
          create: args.basket.stores.map((store) => ({
            retailerId: store.retailerId,
            subtotalKopecks: store.subtotalKopecks,
            deliveryKopecks: store.deliveryKopecks,
            minOrderKopecks: store.minOrderKopecks ?? 0,
            minOrderMet: store.minOrderMet,
            itemCount: store.itemCount,
          })),
        },
      },
      select: { id: true, status: true },
    });

    const savedItems = await this.db.basketItem.findMany({
      where: { basketId: created.id },
      include: { product: { include: { retailer: { select: { code: true, nameRu: true } } } } },
      orderBy: { id: 'asc' },
    });

    const listId = await this.buildShoppingList(args.userId, args.mealPlanId, created.id, savedItems);

    return {
      basketId: created.id,
      status: created.status,
      items: savedItems.map((item) => {
        const reason = (item.reason ?? {}) as Record<string, unknown>;
        return {
          id: item.id,
          productId: item.productId,
          titleRu: item.product.titleRu,
          ingredientNameRu: typeof reason.ingredientNameRu === 'string' ? reason.ingredientNameRu : null,
          retailerCode: item.product.retailer.code,
          retailerNameRu: item.product.retailer.nameRu,
          packages: item.packages,
          packageHint: typeof reason.packageHint === 'string' ? reason.packageHint : '',
          unitPriceKopecks: item.unitPriceKopecks,
          lineTotalKopecks: item.lineTotalKopecks,
          requiredGrams: item.requiredGrams,
          purchasedGrams: item.purchasedGrams,
          leftoverGrams: item.leftoverGrams,
          fromPantry: item.fromPantry,
          priceFetchedAt: typeof reason.priceFetchedAt === 'string' ? reason.priceFetchedAt : null,
          priceStale: reason.priceStale === true,
          sourceType: typeof reason.sourceType === 'string' ? reason.sourceType : item.product.sourceType,
          availability: typeof reason.availability === 'string' ? reason.availability : 'UNKNOWN',
          availabilityConfirmed: reason.availabilityConfirmed === true,
          reasons: Array.isArray(reason.reasons) ? (reason.reasons as BasketItemView['reasons']) : [],
          alternatives: Array.isArray(reason.alternatives) ? (reason.alternatives as BasketItemView['alternatives']) : [],
        };
      }),
      listId,
    };
  }

  /** Список покупок: позиции с количеством и объяснением «для каких блюд». */
  private async buildShoppingList(
    userId: string,
    mealPlanId: string,
    basketId: string,
    items: {
      id: string;
      productId: string;
      packages: number;
      reason: unknown;
      product: { titleRu: string };
    }[],
  ): Promise<string> {
    const list = await this.db.shoppingList.create({
      data: { userId, mealPlanId, basketId },
      select: { id: true },
    });

    let position = 0;
    for (const item of items) {
      const reason = (item.reason ?? {}) as { ingredientNameRu?: string; reasons?: { messageRu: string }[] };
      const needed = Array.isArray(reason.reasons) ? reason.reasons.map((entry) => entry.messageRu) : [];
      await this.db.shoppingListItem.create({
        data: {
          listId: list.id,
          basketItemId: item.id,
          productId: item.productId,
          nameRu: item.product.titleRu,
          quantityText: `${item.packages} шт × ${reason.ingredientNameRu ?? item.product.titleRu}`,
          neededForRecipes: needed,
          position: position++,
        },
      });
    }
    return list.id;
  }

  private async productMeta(productIds: string[]) {
    const rows = await this.db.retailerProduct.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        packageGrams: true,
        packageMl: true,
        unit: { select: { nameRu: true } },
      },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  private packageHint(packageGrams: number | null, packageMl: number | null, unitName: string | null): string {
    if (packageGrams && packageGrams > 0) return `${packageGrams} г`;
    if (packageMl && packageMl > 0) return `${packageMl} мл`;
    return unitName ?? 'упаковка';
  }

  private priceFreshness(basket: BasketDraft) {
    const dates = basket.items.map((item) => item.priceFetchedAt.getTime());
    return {
      staleCount: basket.items.filter((item) => item.priceStale).length,
      oldestFetchedAt: dates.length > 0 ? new Date(Math.min(...dates)).toISOString() : null,
      newestFetchedAt: dates.length > 0 ? new Date(Math.max(...dates)).toISOString() : null,
    };
  }
}
