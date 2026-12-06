import { Inject, Injectable } from '@nestjs/common';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { AUDIT_SERVICE_TOKEN } from '../../common/audit/audit.service.js';
import type { AuditService } from '../../common/audit/audit.service.js';
import { badRequest, conflict, notFound } from '../../common/errors/app-error.js';

export const SHOPPING_SERVICE_TOKEN = 'SHOPPING_SERVICE';

export interface ShoppingListView {
  id: string;
  mealPlanId: string | null;
  basketId: string | null;
  createdAt: string | null;
  closedAt: string | null;
  itemCount: number;
  checkedCount: number;
  excludedCount: number;
  totalKopecks: number;
  groups: {
    retailerCode: string | null;
    retailerNameRu: string | null;
    subtotalKopecks: number;
    deliveryKopecks: number;
    minOrderKopecks: number | null;
    minOrderMet: boolean | null;
    items: {
      id: string;
      nameRu: string;
      quantityText: string;
      neededForRecipes: string[];
      isChecked: boolean;
      isExcluded: boolean;
      packages: number | null;
      lineTotalKopecks: number | null;
      productId: string | null;
      sourceType: string | null;
      position: number;
    }[];
  }[];
}

@Injectable()
export class ShoppingService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditService,
  ) {}

  async list(userId: string): Promise<{ id: string; createdAt: string | null; closedAt: string | null; itemCount: number; totalKopecks: number }[]> {
    const rows = await this.db.shoppingList.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        items: { select: { isExcluded: true, basketItem: { select: { lineTotalKopecks: true } } } },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
      itemCount: row.items.length,
      totalKopecks: row.items.reduce((sum, item) => sum + (item.basketItem?.lineTotalKopecks ?? 0), 0),
    }));
  }

  async view(userId: string, listId: string): Promise<ShoppingListView> {
    const list = await this.db.shoppingList.findUnique({
      where: { id: listId },
      include: {
        basket: { include: { stores: true } },
        items: {
          include: {
            basketItem: { include: { product: { include: { retailer: { select: { code: true, nameRu: true } } } } } },
            product: { include: { retailer: { select: { code: true, nameRu: true } } } },
          },
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!list || list.userId !== userId) throw notFound('Список покупок не найден');

    const storeRetailerIds = [...new Set((list.basket?.stores ?? []).map((store) => store.retailerId))];
    const storeRetailers = await this.db.retailer.findMany({
      where: { id: { in: storeRetailerIds } },
      select: { id: true, code: true, nameRu: true },
    });
    const retailerById = new Map(storeRetailers.map((retailer) => [retailer.id, retailer]));

    const groups = new Map<string, ShoppingListView['groups'][number]>();
    for (const store of list.basket?.stores ?? []) {
      groups.set(store.retailerId, {
        retailerCode: retailerById.get(store.retailerId)?.code ?? null,
        retailerNameRu: retailerById.get(store.retailerId)?.nameRu ?? 'Магазин',
        subtotalKopecks: store.subtotalKopecks,
        deliveryKopecks: store.deliveryKopecks,
        minOrderKopecks: store.minOrderKopecks,
        minOrderMet: store.minOrderMet,
        items: [],
      });
    }

    for (const item of list.items) {
      const retailerId = item.basketItem?.retailerId ?? null;
      const retailer = item.basketItem?.product.retailer ?? item.product?.retailer ?? null;
      const key = retailerId ?? 'no_store';
      if (!groups.has(key)) {
        groups.set(key, {
          retailerCode: retailer?.code ?? null,
          retailerNameRu: retailer?.nameRu ?? 'Без сети',
          subtotalKopecks: 0,
          deliveryKopecks: 0,
          minOrderKopecks: null,
          minOrderMet: null,
          items: [],
        });
      }
      const group = groups.get(key)!;
      const reason = (item.basketItem?.reason ?? {}) as { sourceType?: string };
      group.items.push({
        id: item.id,
        nameRu: item.nameRu,
        quantityText: item.quantityText,
        neededForRecipes: Array.isArray(item.neededForRecipes) ? (item.neededForRecipes as string[]) : [],
        isChecked: item.isChecked,
        isExcluded: item.isExcluded,
        packages: item.basketItem?.packages ?? null,
        lineTotalKopecks: item.isExcluded ? 0 : (item.basketItem?.lineTotalKopecks ?? 0),
        productId: item.productId,
        sourceType: reason.sourceType ?? null,
        position: item.position,
      });
    }

    return {
      id: list.id,
      mealPlanId: list.mealPlanId,
      basketId: list.basketId,
      createdAt: list.createdAt.toISOString(),
      closedAt: list.closedAt ? list.closedAt.toISOString() : null,
      itemCount: list.items.length,
      checkedCount: list.items.filter((item) => item.isChecked).length,
      excludedCount: list.items.filter((item) => item.isExcluded).length,
      totalKopecks: list.items.reduce((sum, item) => (item.isExcluded ? sum : sum + (item.basketItem?.lineTotalKopecks ?? 0)), 0),
      groups: [...groups.values()].filter((group) => group.items.length > 0),
    };
  }

  async updateItem(
    userId: string,
    itemId: string,
    input: { isChecked?: boolean; isExcluded?: boolean; quantityPackages?: number },
  ) {
    const item = await this.db.shoppingListItem.findUnique({
      where: { id: itemId },
      include: { list: true, basketItem: { include: { product: { select: { packageGrams: true, packageMl: true } } } } },
    });
    if (!item || item.list.userId !== userId) throw notFound('Позиция списка не найдена');
    if (item.list.closedAt) throw conflict('Список закрыт: измените его нельзя');

    const data: Record<string, unknown> = {};
    if (typeof input.isChecked === 'boolean') {
      data.isChecked = input.isChecked;
      data.checkedAt = input.isChecked ? new Date() : null;
    }
    if (typeof input.isExcluded === 'boolean') data.isExcluded = input.isExcluded;

    if (typeof input.quantityPackages === 'number') {
      if (!item.basketItem) throw badRequest('У позиции нет товара корзины: количество менять нечего');
      const packages = input.quantityPackages;
      const product = item.basketItem.product;
      const unitGrams = product?.packageGrams ?? null;
      const newTotal = item.basketItem.unitPriceKopecks * packages;
      await this.db.basketItem.update({
        where: { id: item.basketItemId! },
        data: {
          packages,
          lineTotalKopecks: newTotal,
          purchasedGrams: unitGrams ? unitGrams * packages : item.basketItem.purchasedGrams,
        },
      });
      await this.recalcBasketTotals(item.basketItem.basketId);
      data.quantityText = `${packages} шт × ${unitGrams ? `${unitGrams} г` : 'упаковка'}`;
      // Корзина после ручной правки больше не соответствует расчёту: помечаем устаревшей.
      await this.db.shoppingBasket.update({
        where: { id: item.basketItem.basketId },
        data: { status: 'STALE' },
      });
    }

    const updated = await this.db.shoppingListItem.update({ where: { id: itemId }, data });

    await this.audit.record({
      actorUserId: userId,
      action: 'shopping.item.update',
      entity: 'ShoppingListItem',
      entityId: itemId,
      meta: { ...input },
    });

    return {
      id: updated.id,
      isChecked: updated.isChecked,
      isExcluded: updated.isExcluded,
      quantityText: updated.quantityText,
    };
  }

  /** Замена товара в списке на другой товар той же сети (цена пересчитывается по товару). */
  async replaceItemProduct(userId: string, itemId: string, productId: string) {
    const item = await this.db.shoppingListItem.findUnique({
      where: { id: itemId },
      include: { list: true, basketItem: true },
    });
    if (!item || item.list.userId !== userId) throw notFound('Позиция списка не найдена');
    if (!item.basketItemId || !item.basketItem) throw badRequest('У позиции нет корзины: замена товара доступна только для позиций корзины');
    const basketItem = item.basketItem;

    const product = await this.db.retailerProduct.findUnique({
      where: { id: productId },
      include: { prices: { where: { isCurrent: true }, orderBy: { fetchedAt: 'desc' }, take: 1 } },
    });
    if (!product) throw notFound('Товар не найден');
    const price = product.prices[0];
    if (!price) throw conflict('У товара нет актуальной цены — подставить его нельзя');

    await this.db.basketItem.update({
      where: { id: basketItem.id },
      data: { productId, unitPriceKopecks: price.priceKopecks, lineTotalKopecks: price.priceKopecks * basketItem.packages },
    });
    await this.recalcBasketTotals(basketItem.basketId);
    const updatedItem = await this.db.shoppingListItem.update({
      where: { id: itemId },
      data: { productId, nameRu: product.titleRu },
    });
    await this.db.shoppingBasket.update({
      where: { id: basketItem.basketId },
      data: { status: 'STALE' },
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'shopping.item.replace_product',
      entity: 'ShoppingListItem',
      entityId: itemId,
      meta: { fromProductId: item.productId, toProductId: productId, priceKopecks: price.priceKopecks },
    });

    return { id: updatedItem.id, productId, nameRu: product.titleRu, priceKopecks: price.priceKopecks };
  }

  async close(userId: string, listId: string) {
    const list = await this.db.shoppingList.findUnique({ where: { id: listId } });
    if (!list || list.userId !== userId) throw notFound('Список покупок не найден');
    await this.db.shoppingList.update({ where: { id: listId }, data: { closedAt: new Date() } });
    return { closed: true as const };
  }

  private async recalcBasketTotals(basketId: string): Promise<void> {
    const items = await this.db.basketItem.findMany({ where: { basketId }, select: { lineTotalKopecks: true, retailerId: true, basketId: true } });
    const productsKopecks = items.reduce((sum, item) => sum + item.lineTotalKopecks, 0);
    const stores = await this.db.basketStoreSummary.findMany({ where: { basketId } });
    let deliveryKopecks = 0;
    for (const store of stores) {
      const subtotal = items.filter((item) => item.retailerId === store.retailerId).reduce((sum, item) => sum + item.lineTotalKopecks, 0);
      await this.db.basketStoreSummary.update({
        where: { id: store.id },
        data: { subtotalKopecks: subtotal, minOrderMet: subtotal >= store.minOrderKopecks },
      });
      if (subtotal > 0) deliveryKopecks += store.deliveryKopecks;
    }
    await this.db.shoppingBasket.update({
      where: { id: basketId },
      data: { productsKopecks, deliveryKopecks, totalKopecks: productsKopecks + deliveryKopecks },
    });
  }
}
