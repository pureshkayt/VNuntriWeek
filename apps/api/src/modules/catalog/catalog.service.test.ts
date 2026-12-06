import { describe, expect, it } from 'vitest';

import type { IngredientView, RecipeView, UnitView } from '@nutriweek/domain';
import type { AuditEntry } from '../../common/audit/audit.service.js';
import type { AuditPort } from '../../common/audit/audit.port.js';
import { AppError } from '../../common/errors/app-error.js';
import type { CatalogDbPort, CatalogRepositoryPort, UserContextPort } from './catalog.service.js';
import { CatalogService } from './catalog.service.js';
import type { CatalogRetailerDto, CatalogStoreDto } from './catalog.service.js';
import type { ProductView } from './catalog.types.js';

/**
 * Unit-тесты CatalogService: без Nest-приложения и без БД.
 * Фейки подставляются через порты конструктора (CatalogDbPort / CatalogRepositoryPort / UserContextPort).
 */

const USER_ID = '11111111-1111-4111-8111-111111111111';
const RETAILER_ID = '22222222-2222-4222-8222-222222222222';

function productView(overrides: Partial<ProductView>): ProductView {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    retailerCode: 'lenta',
    retailerNameRu: 'Лента',
    externalProductId: 'SKU-1',
    titleRu: 'Молоко 2,5% 900 мл',
    brand: 'Домик в деревне',
    category: 'Молочное',
    barcode: '4600000000000',
    packageQuantity: 1,
    packageGrams: null,
    packageMl: 900,
    compositionRu: 'молоко нормализованное',
    compositionKnown: true,
    nutritionKnown: true,
    allergensKnown: true,
    sourceType: 'USER_IMPORT',
    sourceName: 'Прайс Лента 01.12.2025',
    imageUrl: null,
    priceKopecks: 8990,
    oldPriceKopecks: null,
    discountPercent: null,
    promoNote: null,
    priceFetchedAt: new Date().toISOString(),
    staleAfterHours: 48,
    availability: 'IN_STOCK',
    availabilityConfirmed: true,
    availabilityCheckedAt: new Date().toISOString(),
    ingredients: [],
    ...overrides,
  };
}

class FakeAudit implements AuditPort {
  readonly entries: AuditEntry[] = [];
  async record(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
  }
}

interface PriceState {
  productId: string;
  isCurrent: boolean;
}

class FakeDb implements CatalogDbPort {
  readonly priceUpdates: { productId: string; isCurrent: boolean }[] = [];
  readonly priceCreates: { productId: string; priceKopecks: number; sourceType: string; isCurrent: boolean }[] = [];
  readonly availabilityCreates: { productId: string; status: string }[] = [];
  readonly linkUpserts: { ingredientId: string; productId: string }[] = [];
  readonly syncRuns: { id: string; data: Record<string, unknown> }[] = [];
  readonly retailerUpdates: Record<string, unknown>[] = [];

  private readonly prices: PriceState[];

  constructor(options: { prices?: PriceState[] } = {}) {
    this.prices = options.prices ?? [];
  }

  retailer = {
    findUnique: async (args: { where: { code: string } }) =>
      args.where.code === 'lenta' ? { id: RETAILER_ID, code: 'lenta' } : null,
    update: async (args: { where: { code: string }; data: Record<string, unknown> }) => {
      this.retailerUpdates.push({ code: args.where.code, ...args.data });
      return { id: RETAILER_ID };
    },
  };

  unit = {
    findMany: async () => [
      { id: 'unit-ml', code: 'мл' },
      { id: 'unit-pcs', code: 'шт' },
      { id: 'unit-g', code: 'г' },
    ],
  };

  ingredient = {
    findMany: async () => [{ id: 'ing-milk', code: 'milk' }],
  };

  retailerProduct = {
    upsert: async (args: {
      where: { retailerId_externalProductId: { retailerId: string; externalProductId: string } };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
      select: { id: true };
    }) => ({ id: `prod-${args.where.retailerId_externalProductId.externalProductId}` }),
  };

  productPrice = {
    updateMany: async (args: { where: { productId: string; isCurrent: boolean }; data: { isCurrent: boolean } }) => {
      const affected = this.prices.filter((p) => p.productId === args.where.productId && p.isCurrent);
      for (const p of affected) p.isCurrent = args.data.isCurrent;
      this.priceUpdates.push({ productId: args.where.productId, isCurrent: args.data.isCurrent });
      return { count: affected.length };
    },
    create: async (args: {
      data: {
        productId: string;
        priceKopecks: number;
        oldPriceKopecks: number | null;
        discountPercent: number | null;
        promoNote: string | null;
        sourceType: 'DEMO' | 'USER_IMPORT';
        sourceName: string;
        fetchedAt: Date;
        staleAfterHours: number;
        isCurrent: boolean;
      };
    }) => {
      this.prices.push({ productId: args.data.productId, isCurrent: args.data.isCurrent });
      this.priceCreates.push({
        productId: args.data.productId,
        priceKopecks: args.data.priceKopecks,
        sourceType: args.data.sourceType,
        isCurrent: args.data.isCurrent,
      });
      return { id: `price-${this.priceCreates.length}` };
    },
  };

  productAvailability = {
    create: async (args: {
      data: { productId: string; status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'; confirmed: boolean; sourceType: 'DEMO' | 'USER_IMPORT'; checkedAt: Date };
    }) => {
      this.availabilityCreates.push({ productId: args.data.productId, status: args.data.status });
      return { id: `avail-${this.availabilityCreates.length}` };
    },
  };

  ingredientProductLink = {
    upsert: async (args: {
      where: { ingredientId_productId: { ingredientId: string; productId: string } };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
      select: { id: true };
    }) => {
      this.linkUpserts.push({
        ingredientId: args.where.ingredientId_productId.ingredientId,
        productId: args.where.ingredientId_productId.productId,
      });
      return { id: `link-${this.linkUpserts.length}` };
    },
  };

  catalogSyncRun = {
    create: async (args: { data: Record<string, unknown>; select: { id: true } }) => {
      const id = `run-${this.syncRuns.length + 1}`;
      this.syncRuns.push({ id, data: { ...args.data } });
      return { id };
    },
    update: async (args: { where: { id: string }; data: Record<string, unknown> }) => {
      const run = this.syncRuns.find((r) => r.id === args.where.id);
      if (run) Object.assign(run.data, args.data);
      return { id: args.where.id };
    },
    findMany: async () => [],
  };

  /** Итог: какие цены остались «текущими» после импорта. */
  currentPrices(): string[] {
    return this.prices.filter((p) => p.isCurrent).map((p) => p.productId);
  }
}

const RETAILER_ROW: CatalogRetailerDto = {
  id: RETAILER_ID,
  code: 'lenta',
  nameRu: 'Лента',
  adapterKey: 'none',
  providerKind: 'NONE',
  requiresApiKey: false,
  deliveryAvailable: true,
  deliveryFeeRub: 199,
  minOrderRub: 500,
  isActive: true,
  lastSyncAt: null,
  syncStatus: null,
  productsCount: 2,
  storesCount: 1,
  autoSyncAvailable: false,
};

const STORES: CatalogStoreDto[] = [
  { id: 'st-1', retailerCode: 'lenta', retailerNameRu: 'Лента', externalStoreId: 'L-1', nameRu: 'Лента на Энгельса', city: 'Санкт-Петербург', region: 'ЛО' },
  { id: 'st-2', retailerCode: 'lenta', retailerNameRu: 'Лента', externalStoreId: 'L-2', nameRu: 'Лента на Кузнецова', city: 'Москва', region: null },
];

class FakeRepository implements CatalogRepositoryPort {
  constructor(private readonly products: ProductView[]) {}

  async loadUnits(): Promise<Map<string, UnitView>> {
    return new Map<string, UnitView>();
  }
  async loadIngredients(): Promise<Map<string, IngredientView>> {
    return new Map<string, IngredientView>();
  }
  async loadRecipes(): Promise<RecipeView[]> {
    return [];
  }
  async listRetailers(): Promise<CatalogRetailerDto[]> {
    return [RETAILER_ROW];
  }
  async listStores(city?: string): Promise<CatalogStoreDto[]> {
    return city ? STORES.filter((s) => s.city === city) : STORES;
  }
  async searchProducts(query: string): Promise<ProductView[]> {
    const q = query.toLowerCase();
    return this.products.filter((p) => p.titleRu.toLowerCase().includes(q));
  }
  async productById(productId: string): Promise<ProductView | null> {
    return this.products.find((p) => p.id === productId) ?? null;
  }
}

class FakeUserContext implements UserContextPort {
  async retailerCodesFor(): Promise<string[]> {
    return ['lenta'];
  }
}

function build(options: { products?: ProductView[]; dbOptions?: { prices?: PriceState[] } } = {}): {
  service: CatalogService;
  db: FakeDb;
  audit: FakeAudit;
} {
  const db = new FakeDb(options.dbOptions);
  const audit = new FakeAudit();
  const service = new CatalogService(db, new FakeRepository(options.products ?? []), new FakeUserContext(), audit);
  return { service, db, audit };
}

describe('CatalogService: справочники', () => {
  it('списывает сети честно: autoSyncAvailable=false и пояснение про импорт', async () => {
    const { service } = build();
    const result = await service.listRetailers();

    expect(result.retailers).toHaveLength(1);
    expect(result.retailers[0]?.autoSyncAvailable).toBe(false);
    expect(result.notice).toContain('POST /catalog/import');
  });

  it('магазины фильтруются по городу', async () => {
    const { service } = build();
    const all = await service.listStores();
    const spb = await service.listStores('Санкт-Петербург');

    expect(all.stores).toHaveLength(2);
    expect(all.city).toBeNull();
    expect(spb.stores.map((s) => s.city)).toEqual(['Санкт-Петербург']);
    expect(spb.city).toBe('Санкт-Петербург');
  });
});

describe('CatalogService: поиск и карточка товара', () => {
  it('демо-товар помечается как демо, реальная цена из другой сети не попадает в выдачу', async () => {
    const demo = productView({ id: 'p-demo', sourceType: 'DEMO' });
    const real = productView({ id: 'p-real', externalProductId: 'SKU-2', titleRu: 'Творог 5%' });

    const { service } = build({ products: [demo, real] });
    const result = await service.searchProducts(USER_ID, 'молок', 10);

    expect(result.items.map((i) => i.id)).toEqual(['p-demo']);
    expect(result.total).toBe(1);
    expect(result.limit).toBe(10);
    expect(result.retailerCodes).toEqual(['lenta']);
    expect(result.isDemoCatalog).toBe(true);
    // Демо-цена никогда не подаётся как актуальная.
    expect(result.items[0]?.priceStale).toBe(true);
    expect(result.items[0]?.isDemoCatalog).toBe(true);
  });

  it('свежая импортированная цена не помечается устаревшей', async () => {
    const { service } = build({ products: [productView({ id: 'p-real' })] });
    const item = await service.productById(USER_ID, 'p-real');

    expect(item.priceStale).toBe(false);
    expect(item.isDemoCatalog).toBe(false);
    expect(item.priceAgeHours).toBe(0);
  });

  it('цена старше maxUsefulAgeHours помечается непригодной', async () => {
    const old = productView({ id: 'p-old', priceFetchedAt: new Date(Date.now() - 200 * 3_600_000).toISOString() });
    const { service } = build({ products: [old] });
    const item = await service.productById(USER_ID, 'p-old');

    expect(item.priceStale).toBe(true);
    expect(item.freshnessLabel).toContain('168');
  });

  it('отсутствующий товар и товар чужой сети → 404', async () => {
    const foreign = productView({ id: 'p-foreign', retailerCode: 'vkusvill' });
    const { service } = build({ products: [foreign] });

    await expect(service.productById(USER_ID, 'nope')).rejects.toBeInstanceOf(AppError);
    await expect(service.productById(USER_ID, 'p-foreign')).rejects.toMatchObject({
      status: 404,
      userMessage: 'Товар не найден в выбранных вами магазинах',
    });
  });
});

describe('CatalogService: импорт прайса', () => {
  const baseInput = {
    retailerCode: 'lenta',
    format: 'CSV' as const,
    sourceName: 'Прайс-лист декабрь',
    asDemo: false,
  };

  it('битые строки возвращаются в errors[], валидные импортируются', async () => {
    const csv = [
      'артикул,наименование,количество,цена,наличие,продукт',
      'SKU-1,"Молоко 2,5%",900,89.90,есть,milk',
      ',Без артикула,1,50.00,есть,',
      'SKU-2,,1,70.00,есть,',
      'SKU-3,Кефир,0,60.00,есть,',
      'SKU-4,Сметана 20%,1,-5.00,есть,',
    ].join('\n');

    const { service, db, audit } = build();
    const result = await service.importCatalog(
      { ...baseInput, dataBase64: Buffer.from(csv, 'utf8').toString('base64') },
      USER_ID,
    );

    expect(result.linesTotal).toBe(5);
    expect(result.productsImported).toBe(1);
    expect(result.pricesImported).toBe(1);
    expect(result.linksCreated).toBe(1);
    expect(result.sourceType).toBe('USER_IMPORT');
    expect(result.isDemoCatalog).toBe(false);

    const messages = result.errors.map((e) => `${e.line}: ${e.message}`);
    expect(messages).toHaveLength(4);
    expect(messages[0]).toContain('Нет артикула');
    expect(messages[1]).toContain('нет названия товара');
    expect(messages[2]).toContain('количество в упаковке должно быть больше 0');
    expect(messages[3]).toContain('цена меньше нуля');

    expect(db.availabilityCreates).toEqual([{ productId: 'prod-SKU-1', status: 'IN_STOCK' }]);
    // Связь с ингредиентом создана по ingredientCode из справочника.
    expect(db.linkUpserts).toEqual([{ ingredientId: 'ing-milk', productId: 'prod-SKU-1' }]);
    expect(audit.entries[0]?.action).toBe('catalog.import');
    expect(audit.entries[0]?.meta?.rowErrors).toBe(4);
  });

  it('старые «текущие» цены помечаются isCurrent=false, новая становится единственной текущей', async () => {
    const json = JSON.stringify([{ externalProductId: 'SKU-1', titleRu: 'Молоко 2,5%', packageQuantity: 1, priceKopecks: 9490 }]);

    const { service, db } = build({ dbOptions: { prices: [{ productId: 'prod-SKU-1', isCurrent: true }] } });
    const result = await service.importCatalog(
      { ...baseInput, format: 'JSON', dataBase64: Buffer.from(json, 'utf8').toString('base64') },
      USER_ID,
    );

    expect(result.pricesImported).toBe(1);
    expect(db.priceUpdates).toEqual([{ productId: 'prod-SKU-1', isCurrent: false }]);
    expect(db.currentPrices()).toEqual(['prod-SKU-1']);
    expect(db.priceCreates[0]).toMatchObject({ priceKopecks: 9490, sourceType: 'USER_IMPORT', isCurrent: true });
    expect(db.syncRuns[0]?.data.status).toBe('SUCCEEDED');
    expect(db.retailerUpdates.at(-1)).toMatchObject({ code: 'lenta', syncStatus: 'SUCCEEDED' });
  });

  it('asDemo=true помечает импорт как DEMO и предупреждает в notice', async () => {
    const { service, db } = build();
    const result = await service.importCatalog(
      { ...baseInput, asDemo: true, rows: [{ externalProductId: 'SKU-9', titleRu: 'Демо-товар', packageQuantity: 1, priceRub: 10 }] },
      USER_ID,
    );

    expect(result.sourceType).toBe('DEMO');
    expect(result.isDemoCatalog).toBe(true);
    expect(result.notice).toContain('DEMO');
    expect(db.priceCreates[0]?.sourceType).toBe('DEMO');
  });

  it('неизвестная единица измерения — ошибка строки, остальные строки импортируются', async () => {
    const { service } = build();
    const result = await service.importCatalog(
      {
        ...baseInput,
        rows: [
          { externalProductId: 'SKU-A', titleRu: 'Товар с странной единицей', packageQuantity: 1, unitCode: 'дюжина', priceRub: 10 },
          { externalProductId: 'SKU-B', titleRu: 'Обычный товар', packageQuantity: 2, unitCode: 'шт', priceRub: 20 },
        ],
      },
      USER_ID,
    );

    expect(result.productsImported).toBe(1);
    expect(result.errors).toEqual([{ line: 1, message: 'Неизвестная единица измерения «дюжина»: добавьте её в справочник Unit' }]);
  });

  it('ни одной валидной строки → 422 и FAILED-синхронизация', async () => {
    const { service, db } = build();
    await expect(
      service.importCatalog({ ...baseInput, rows: [{ externalProductId: '', titleRu: 'Без артикула' }] }, USER_ID),
    ).rejects.toMatchObject({ status: 422 });

    expect(db.syncRuns[0]?.data.status).toBe('FAILED');
    expect(db.retailerUpdates.at(-1)).toMatchObject({ syncStatus: 'FAILED' });
  });

  it('неизвестная сеть → 404', async () => {
    const { service } = build();
    await expect(
      service.importCatalog(
        { ...baseInput, retailerCode: 'azbuka', rows: [{ externalProductId: 'X', titleRu: 'X', packageQuantity: 1 }] },
        USER_ID,
      ),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('русские заголовки CSV распознаются, цена в копейках остаётся целой', async () => {
    const rubCsv = ['артикул,наименование,количество,цена', 'SKU-R,Гречка,1,45.55'].join('\n');
    const { service, db } = build();
    const result = await service.importCatalog(
      { ...baseInput, dataBase64: Buffer.from(rubCsv, 'utf8').toString('base64') },
      USER_ID,
    );

    expect(result.productsImported).toBe(1);
    // 45.55 ₽ → ровно 4555 копеек, дробных денег в модели нет.
    expect(db.priceCreates[0]?.priceKopecks).toBe(4555);
  });

  it('пустой CSV → 422 с FAILED-синхронизацией', async () => {
    const { service, db } = build();
    await expect(
      service.importCatalog({ ...baseInput, dataBase64: Buffer.from('артикул,наименование', 'utf8').toString('base64') }, USER_ID),
    ).rejects.toMatchObject({ status: 422 });

    expect(db.syncRuns[0]?.data.status).toBe('FAILED');
  });
});

describe('CatalogService: история импортов', () => {
  it('syncRuns возвращает пустой список, когда запусков не было', async () => {
    const { service } = build();
    expect(await service.syncRuns()).toEqual([]);
  });
});
