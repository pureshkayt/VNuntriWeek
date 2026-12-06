import { Inject, Injectable } from '@nestjs/common';
import type { IngredientView, ProductCandidate, RecipeView, StoreTerms, UnitView } from '@nutriweek/domain';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { num, toFixed } from '../../common/mapping/numeric.js';
import type { ProductRow, ProductView } from './catalog.types.js';

/**
 * Слой доступа к справочникам и каталогу.
 *
 * Здесь строки Prisma превращаются в доменные представления (IngredientView,
 * RecipeView, StoreTerms). Domain-пакет не знает о Prisma — вся адаптация тут.
 */
/** Токен DI для репозитория каталога (регистрируется в CatalogModule). */
export const CATALOG_REPOSITORY_TOKEN = 'CATALOG_REPOSITORY';

@Injectable()
export class CatalogRepository {
  constructor(@Inject(PRISMA_TOKEN) private readonly db: PrismaService) {}

  async loadUnits(): Promise<Map<string, UnitView>> {
    const rows = await this.db.unit.findMany();
    const map = new Map<string, UnitView>();
    for (const row of rows) {
      map.set(row.id, {
        id: row.id,
        code: row.code,
        nameRu: row.nameRu,
        kind: row.kind,
        gramsEquivalent: toFixed(row.gramsEquivalent, 4, 0) || null,
        mlEquivalent: toFixed(row.mlEquivalent, 4, 0) || null,
      });
    }
    return map;
  }

  async loadAllergens(): Promise<Map<string, { id: string; code: string; nameRu: string }>> {
    const rows = await this.db.allergen.findMany();
    const map = new Map<string, { id: string; code: string; nameRu: string }>();
    for (const row of rows) map.set(row.id, { id: row.id, code: row.code, nameRu: row.nameRu });
    return map;
  }

  /** Ингредиент + КБЖУ + аллергены: базовые данные для расчётов рациона. */
  async loadIngredients(ingredientIds?: string[]): Promise<Map<string, IngredientView>> {
    const rows = await this.db.ingredient.findMany({
      where: ingredientIds && ingredientIds.length > 0 ? { id: { in: ingredientIds } } : {},
      include: {
        nutrition: true,
        allergens: { include: { allergen: true } },
      },
    });

    const map = new Map<string, IngredientView>();
    for (const row of rows) {
      map.set(row.id, {
        id: row.id,
        code: row.code,
        nameRu: row.nameRu,
        category: row.category,
        storageClass: row.storageClass,
        defaultUnitId: row.defaultUnitId,
        unitMassGrams: row.unitMassGrams === null ? null : Number(row.unitMassGrams),
        nutritionKnown: row.nutritionKnown,
        compositionKnown: row.compositionKnown,
        nutrition: row.nutrition
          ? {
              perBase: row.nutrition.perBase,
              kcal: row.nutrition.kcal,
              proteinG: toFixed(row.nutrition.proteinG, 2),
              fatG: toFixed(row.nutrition.fatG, 2),
              carbsG: toFixed(row.nutrition.carbsG, 2),
              fiberG: toFixed(row.nutrition.fiberG, 2, 0) || null,
              sugarG: toFixed(row.nutrition.sugarG, 2, 0) || null,
              saturatedFatG: toFixed(row.nutrition.saturatedFatG, 2, 0) || null,
              saltG: toFixed(row.nutrition.saltG, 2, 0) || null,
              confidence: row.nutrition.confidence,
              sourceName: row.nutrition.sourceName,
            }
          : null,
        allergenCodes: row.allergens
          .filter((link) => !link.isPossibleTrace)
          .map((link) => link.allergen.code)
          .sort(),
        traceAllergenCodes: row.allergens
          .filter((link) => link.isPossibleTrace)
          .map((link) => link.allergen.code)
          .sort(),
      });
    }
    return map;
  }

  /** Рецепты со всеми связями в форме, которую ожидает domain. */
  async loadRecipes(options: { ids?: string[]; publishedOnly?: boolean } = {}): Promise<RecipeView[]> {
    const rows = await this.db.recipe.findMany({
      where: {
        ...(options.ids ? { id: { in: options.ids } } : {}),
        ...(options.publishedOnly === false ? {} : { isPublished: true }),
      },
      include: {
        ingredients: { include: { ingredient: { select: { id: true, nameRu: true } } } },
        tags: { include: { tag: true } },
        equipment: { include: { equipment: true } },
        steps: true,
      },
      orderBy: { slug: 'asc' },
    });

    return rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      titleRu: row.titleRu,
      descriptionRu: row.descriptionRu,
      category: row.category,
      cuisine: row.cuisine,
      servingsDefault: row.servingsDefault,
      cookMinutes: row.cookMinutes,
      prepMinutes: row.prepMinutes,
      difficulty: row.difficulty,
      isVegetarian: row.isVegetarian,
      isVegan: row.isVegan,
      nutritionKnown: row.nutritionKnown,
      imageKey: row.imageKey,
      tags: row.tags.map((link) => link.tag.code).sort(),
      equipmentCodes: row.equipment.map((link) => link.equipment.code).sort(),
      ingredients: row.ingredients
        .slice()
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
        .map((ri) => ({
          id: ri.id,
          recipeId: ri.recipeId,
          ingredientId: ri.ingredientId,
          unitId: ri.unitId,
          quantity: num(ri.quantity, 0),
          position: ri.position,
          isOptional: ri.isOptional,
          isMain: ri.isMain,
          note: ri.note,
          substituteGroup: ri.substituteGroup,
        })),
      steps: row.steps
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((step) => ({ position: step.position, textRu: step.textRu, minutes: step.minutes })),
    }));
  }

  /** Условия сетей (доставка, минимальный заказ) по кодам. */
  async loadRetailerTerms(codes: string[]): Promise<Map<string, StoreTerms>> {
    const rows = await this.db.retailer.findMany({ where: { code: { in: codes }, isActive: true } });
    const map = new Map<string, StoreTerms>();
    for (const row of rows) {
      map.set(row.code, {
        retailerId: row.id,
        retailerCode: row.code,
        retailerNameRu: row.nameRu,
        deliveryAvailable: row.deliveryAvailable,
        deliveryFeeKopecks: row.deliveryFeeKopecks,
        minOrderKopecks: row.minOrderKopecks,
      });
    }
    return map;
  }

  async listRetailers(): Promise<
    {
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
    }[]
  > {
    const rows = await this.db.retailer.findMany({
      orderBy: { code: 'asc' },
      include: { _count: { select: { products: true, stores: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      nameRu: row.nameRu,
      adapterKey: row.adapterKey,
      providerKind: row.providerKind,
      requiresApiKey: row.requiresApiKey,
      deliveryAvailable: row.deliveryAvailable,
      deliveryFeeRub: row.deliveryFeeKopecks === null ? null : num(row.deliveryFeeKopecks, 0) / 100,
      minOrderRub: row.minOrderKopecks === null ? null : num(row.minOrderKopecks, 0) / 100,
      isActive: row.isActive,
      lastSyncAt: row.lastSyncAt ? row.lastSyncAt.toISOString() : null,
      syncStatus: row.syncStatus,
      productsCount: row._count.products,
      storesCount: row._count.stores,
    }));
  }

  async listStores(city?: string): Promise<
    { id: string; retailerCode: string; retailerNameRu: string; externalStoreId: string; nameRu: string; city: string; region: string | null; address: string | null }[]
  > {    const rows = await this.db.retailerStore.findMany({
      where: {
        isActive: true,
        ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
      },
      include: { retailer: { select: { code: true, nameRu: true } } },
      orderBy: [{ city: 'asc' }, { nameRu: 'asc' }],
      take: 200,
    });
    return rows.map((row) => ({
      id: row.id,
      retailerCode: row.retailer.code,
      retailerNameRu: row.retailer.nameRu,
      externalStoreId: row.externalStoreId,
      nameRu: row.nameRu,
      city: row.city,
      region: row.region,
      address: row.address,
    }));
  }

  /**
   * Товары-кандидаты для ингредиентов рациона: связь IngredientProductLink +
   * актуальная цена + наличие + подтверждённость состава.
   *
   * Позиции без актуальной цены не возвращаются: считать корзину без цены нельзя,
   * а «придумывать» цену мы не будем.
   */
  async loadCandidates(
    ingredientIds: readonly string[],
    retailerCodes: readonly string[],
    storeIds: readonly string[] = [],
    city: string | null = null,
  ): Promise<{ candidates: Map<string, ProductCandidate[]>; unpricedIngredients: string[] }> {
    const links = await this.db.ingredientProductLink.findMany({
      where: {
        ingredientId: { in: [...ingredientIds] },
        product: {
          isActive: true,
          retailer: { isActive: true, code: { in: [...retailerCodes] } },
          OR: [{ storeId: null }, { store: {
            isActive: true,
            ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
            ...(storeIds.length ? { id: { in: [...storeIds] } } : {}),
          } }],
        },
      },
      include: {
        product: {
          include: {
            retailer: { select: { id: true, code: true, nameRu: true } },
            prices: { where: { isCurrent: true }, orderBy: { fetchedAt: 'desc' }, take: 1 },
            availability: { orderBy: { checkedAt: 'desc' }, take: 1 },
            allergens: { include: { allergen: { select: { code: true } } } },
          },
        },
      },
    });

    const candidates = new Map<string, ProductCandidate[]>();
    const unpriced = new Set<string>();

    for (const link of links) {
      const product = link.product;
      const price = product.prices[0];
      if (!price) {
        unpriced.add(link.ingredientId);
        continue;
      }
      const availability = product.availability[0] ?? null;
      const list = candidates.get(link.ingredientId) ?? [];
      list.push({
        productId: product.id,
        ingredientId: link.ingredientId,
        retailerId: product.retailer.id,
        retailerCode: product.retailer.code,
        retailerNameRu: product.retailer.nameRu,
        storeId: product.storeId,
        titleRu: product.titleRu,
        brand: product.brand,
        category: product.category,
        unitId: product.unitId,
        packageQuantity: num(product.packageQuantity, 1),
        packageGrams: product.packageGrams,
        packageMl: product.packageMl,
        priceKopecks: price.priceKopecks,
        oldPriceKopecks: price.oldPriceKopecks,
        discountPercent: price.discountPercent,
        promoNote: price.promoNote,
        sourceType: price.sourceType,
        sourceName: price.sourceName,
        priceFetchedAt: price.fetchedAt,
        staleAfterHours: price.staleAfterHours,
        availability: availability?.status ?? 'UNKNOWN',
        availabilityConfirmed: availability?.confirmed ?? false,
        availabilityCheckedAt: availability?.checkedAt ?? price.fetchedAt,
        allergenCodes: product.allergens.map((row) => row.allergen.code).sort(),
        allergensKnown: product.allergensKnown,
        compositionKnown: product.compositionKnown,
        nutritionKnown: product.nutritionKnown,
        nutrition: null,
        matchScore: num(link.matchScore, 1),
      });
      candidates.set(link.ingredientId, list);
    }

    for (const [, list] of candidates) {
      list.sort(
        (a, b) =>
          a.priceKopecks - b.priceKopecks ||
          a.productId.localeCompare(b.productId) ||
          a.ingredientId.localeCompare(b.ingredientId),
      );
    }

    return { candidates, unpricedIngredients: [...unpriced].filter(id => !candidates.has(id)).sort() };
  }

  /** Поиск товара по названию/бренду/штрихкоду — для справочника и ручной замены. */
  async searchProducts(query: string, retailerCodes: readonly string[], limit = 30): Promise<ProductView[]> {
    const rows = await this.db.retailerProduct.findMany({
      where: {
        isActive: true,
        ...(retailerCodes.length > 0 ? { retailer: { code: { in: [...retailerCodes] } } } : {}),
        OR: [
          { titleRu: { contains: query, mode: 'insensitive' } },
          { brand: { contains: query, mode: 'insensitive' } },
          { barcode: query },
        ],
      },
      include: {
        retailer: { select: { code: true, nameRu: true } },
        prices: { where: { isCurrent: true }, orderBy: { fetchedAt: 'desc' }, take: 1 },
        availability: { orderBy: { checkedAt: 'desc' }, take: 1 },
        ingredientLinks: { include: { ingredient: { select: { id: true, nameRu: true } } } },
      },
      orderBy: { titleRu: 'asc' },
      take: limit,
    });

    return rows.map((row) => this.toProductView(row));
  }

  async productById(productId: string): Promise<ProductView | null> {
    const row = await this.db.retailerProduct.findUnique({
      where: { id: productId },
      include: {
        retailer: { select: { code: true, nameRu: true } },
        prices: { where: { isCurrent: true }, orderBy: { fetchedAt: 'desc' }, take: 1 },
        availability: { orderBy: { checkedAt: 'desc' }, take: 1 },
        ingredientLinks: { include: { ingredient: { select: { id: true, nameRu: true } } } },
      },
    });
    return row ? this.toProductView(row) : null;
  }

  private toProductView(row: ProductRow): ProductView {
    const price = row.prices[0] ?? null;
    const availability = row.availability[0] ?? null;
    return {
      id: row.id,
      retailerCode: row.retailer.code,
      retailerNameRu: row.retailer.nameRu,
      externalProductId: row.externalProductId,
      titleRu: row.titleRu,
      brand: row.brand,
      category: row.category,
      barcode: row.barcode,
      packageQuantity: num(row.packageQuantity, 1),
      packageGrams: row.packageGrams,
      packageMl: row.packageMl,
      compositionRu: row.compositionRu,
      compositionKnown: row.compositionKnown,
      nutritionKnown: row.nutritionKnown,
      allergensKnown: row.allergensKnown,
      sourceType: row.sourceType,
      sourceName: row.sourceName,
      imageUrl: row.imageUrl,
      priceKopecks: price?.priceKopecks ?? null,
      oldPriceKopecks: price?.oldPriceKopecks ?? null,
      discountPercent: price?.discountPercent ?? null,
      promoNote: price?.promoNote ?? null,
      priceFetchedAt: price ? price.fetchedAt.toISOString() : null,
      staleAfterHours: price?.staleAfterHours ?? null,
      availability: availability?.status ?? 'UNKNOWN',
      availabilityConfirmed: availability?.confirmed ?? false,
      availabilityCheckedAt: availability ? availability.checkedAt.toISOString() : null,
      ingredients: row.ingredientLinks.map((link) => ({
        ingredientId: link.ingredient.id,
        nameRu: link.ingredient.nameRu,
        matchScore: num(link.matchScore, 1),
      })),
    };
  }
}

