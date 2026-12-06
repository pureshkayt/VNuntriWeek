import { Inject, Injectable } from '@nestjs/common';

import { CONFIG_TOKEN, ConfigService } from '../../common/config/config.service.js';
import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import type { PrismaService } from '../../common/db/prisma.service.js';
import { integrationUnavailable, notFound } from '../../common/errors/app-error.js';
import { CATALOG_REPOSITORY_TOKEN } from '../catalog/catalog.repository.js';
import type { CatalogRepository } from '../catalog/catalog.repository.js';

export const RETAILERS_SERVICE_TOKEN = 'RETAILERS_SERVICE';

/**
 * Контракт адаптера сети. Реализация должна возвращать только данные сети:
 * без додуманных цен и без «похожих» товаров.
 */
export interface RetailerProvider {
  readonly adapterKey: string;
  /** true, если есть реальные креденшалы/доступ и адаптер можно запускать. */
  isConfigured(): boolean;
  fetchCatalog(city?: string): Promise<
    {
      externalProductId: string;
      titleRu: string;
      brand?: string;
      barcode?: string;
      category: string;
      /** Код единицы измерения из справочника Unit (шт, г, мл …). */
      unitCode: string;
      packageQuantity: number;
      packageGrams?: number;
      packageMl?: number;
      priceKopecks: number;
    }[]
  >;
}

@Injectable()
export class RetailersService {
  /**
   * Реестр адаптеров. Сейчас он пуст: у сетей Магнит/Ярче/Пятёрочка/Самокат нет
   * публичного API с выданными нам ключами. Пусть — это documented blocker,
   * а не имитация: загрузка реальных цен идёт через POST /catalog/import.
   */
  private readonly providers: RetailerProvider[] = [];

  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: PrismaService,
    @Inject(CATALOG_REPOSITORY_TOKEN) private readonly catalog: CatalogRepository,
    @Inject(CONFIG_TOKEN) private readonly config: ConfigService,
  ) {}

  async list() {
    const retailers = await this.catalog.listRetailers();
    return {
      retailers: retailers.map((retailer) => ({
        code: retailer.code,
        nameRu: retailer.nameRu,
        adapterKey: retailer.adapterKey,
        providerKind: retailer.providerKind,
        requiresApiKey: retailer.requiresApiKey,
        adapterConfigured: this.providers.some((provider) => provider.adapterKey === retailer.adapterKey && provider.isConfigured()),
        deliveryAvailable: retailer.deliveryAvailable,
        deliveryFeeRub: retailer.deliveryFeeRub,
        minOrderRub: retailer.minOrderRub,
        isActive: retailer.isActive,
        lastSyncAt: retailer.lastSyncAt,
        syncStatus: retailer.syncStatus,
        productsCount: retailer.productsCount,
        storesCount: retailer.storesCount,
      })),
      availableAdapters: this.providers.map((provider) => ({ adapterKey: provider.adapterKey, configured: provider.isConfigured() })),
      syncEnabled: this.config.env.RETAILER_SYNC_ENABLED,
      demoCatalogAllowed: this.config.env.ALLOW_DEMO_CATALOG,
    };
  }

  /**
   * Попытка синхронизации. Честный ответ, если доступа нет: 503 с перечнем
   * того, что нужно настроить, и önerгия — импорт прайса.
   */
  async sync(input: { retailerCode: string; city?: string; force?: boolean }) {
    const retailer = await this.db.retailer.findUnique({ where: { code: input.retailerCode } });
    if (!retailer) throw notFound(`Сеть «${input.retailerCode}» не найдена`);

    const provider = this.providers.find((candidate) => candidate.adapterKey === retailer.adapterKey);
    const reason = !this.config.env.RETAILER_SYNC_ENABLED
      ? 'Синхронизация отключена: RETAILER_SYNC_ENABLED=false'
      : !provider
        ? `Адаптер «${retailer.adapterKey}» не реализован: у сети нет публичного API с выданными нам ключами`
        : !provider.isConfigured()
          ? `Адаптер «${retailer.adapterKey}» не настроен: не заданы креденшалы сети`
          : null;

    if (reason) {
      const run = await this.db.catalogSyncRun.create({
        data: {
          retailerId: retailer.id,
          status: 'FAILED',
          sourceType: retailer.providerKind === 'DEMO' ? 'DEMO' : 'OFFICIAL_API',
          errorText: reason,
          finishedAt: new Date(),
        },
        select: { id: true },
      });
      throw integrationUnavailable(
        `${reason}. Загрузите цены импортом: POST /catalog/import (format=CSV|JSON).`,
        { retailerCode: retailer.code, adapterKey: retailer.adapterKey, syncRunId: run.id, requiredEnv: ['RETAILER_SYNC_ENABLED', `RETAILER_${retailer.adapterKey.toUpperCase()}_API_KEY`] },
      );
    }

    const started = await this.db.catalogSyncRun.create({
      data: { retailerId: retailer.id, status: 'RUNNING', sourceType: 'OFFICIAL_API' },
      select: { id: true },
    });

    try {
      const rows = await provider!.fetchCatalog(input.city);
      const now = new Date();
      const units = await this.db.unit.findMany({ select: { id: true, code: true } });
      const unitIdByCode = new Map(units.map((unit) => [unit.code, unit.id]));
      let prices = 0;
      for (const row of rows) {
        const unitId = unitIdByCode.get(row.unitCode);
        if (!unitId) {
          throw new Error(`Адаптер вернул неизвестную единицу измерения «${row.unitCode}»: справочник Unit нужно дополнить до синхронизации`);
        }
        const product = await this.db.retailerProduct.upsert({
          where: { retailerId_externalProductId: { retailerId: retailer.id, externalProductId: row.externalProductId } },
          create: {
            retailerId: retailer.id,
            externalProductId: row.externalProductId,
            titleRu: row.titleRu,
            brand: row.brand ?? null,
            barcode: row.barcode ?? null,
            category: row.category,
            unitId,
            packageQuantity: row.packageQuantity,
            sourceType: 'OFFICIAL_API',
            sourceName: retailer.nameRu,
            packageGrams: row.packageGrams ?? null,
            packageMl: row.packageMl ?? null,
            compositionKnown: false,
            nutritionKnown: false,
            allergensKnown: false,
          },
          update: { titleRu: row.titleRu, brand: row.brand ?? null, barcode: row.barcode ?? null, unitId, packageQuantity: row.packageQuantity, isActive: true },
          select: { id: true },
        });
        await this.db.productPrice.updateMany({ where: { productId: product.id, isCurrent: true }, data: { isCurrent: false } });
        await this.db.productPrice.create({
          data: {
            productId: product.id,
            priceKopecks: row.priceKopecks,
            sourceType: 'OFFICIAL_API',
            sourceName: retailer.nameRu,
            fetchedAt: now,
            isCurrent: true,
          },
        });
        prices += 1;
      }
      await this.db.catalogSyncRun.update({
        where: { id: started.id },
        data: { status: 'SUCCEEDED', finishedAt: new Date(), productsSeen: rows.length, pricesSeen: prices },
      });
      await this.db.retailer.update({ where: { code: retailer.code }, data: { lastSyncAt: now, syncStatus: 'SUCCEEDED' } });
      return { syncRunId: started.id, productsSeen: rows.length, pricesSeen: prices };
    } catch (error) {
      await this.db.catalogSyncRun.update({
        where: { id: started.id },
        data: { status: 'FAILED', finishedAt: new Date(), errorText: error instanceof Error ? error.message : String(error) },
      });
      await this.db.retailer.update({ where: { code: retailer.code }, data: { syncStatus: 'FAILED' } });
      throw error;
    }
  }

  async syncRuns(retailerCode?: string) {
    const where = retailerCode
      ? { retailer: { code: retailerCode } }
      : {};
    const rows = await this.db.catalogSyncRun.findMany({
      where,
      orderBy: { startedAt: 'desc' },
      take: 50,
      include: { retailer: { select: { code: true, nameRu: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      retailerCode: row.retailer.code,
      retailerNameRu: row.retailer.nameRu,
      status: row.status,
      sourceType: row.sourceType,
      productsSeen: row.productsSeen,
      pricesSeen: row.pricesSeen,
      errorText: row.errorText,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    }));
  }
}
