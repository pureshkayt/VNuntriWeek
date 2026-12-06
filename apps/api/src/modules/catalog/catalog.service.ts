import { Inject, Injectable } from '@nestjs/common';
import { PRICE_FRESHNESS } from '@nutriweek/shared';
import type { CatalogImportInput, SourceType } from '@nutriweek/shared';
import { evaluateFreshness } from '@nutriweek/domain';
import type { IngredientView, RecipeView, UnitView } from '@nutriweek/domain';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import { AUDIT_SERVICE_TOKEN } from '../../common/audit/audit.service.js';
import type { AuditPort } from '../../common/audit/audit.port.js';
import { badRequest, notFound, unprocessable } from '../../common/errors/app-error.js';
import { num, toInt } from '../../common/mapping/numeric.js';
import { USER_CONTEXT_SERVICE_TOKEN } from '../users/user-context.service.js';
import { CATALOG_REPOSITORY_TOKEN } from './catalog.repository.js';
import type { ProductView } from './catalog.types.js';

export const CATALOG_SERVICE_TOKEN = 'CATALOG_SERVICE';

/** Минимальный контракт репозитория, который нужен сервису (для unit-тестов). */
export interface CatalogRepositoryPort {
  loadUnits(): Promise<Map<string, UnitView>>;
  loadIngredients(ingredientIds?: string[]): Promise<Map<string, IngredientView>>;
  loadRecipes(options: { ids?: string[]; publishedOnly?: boolean }): Promise<RecipeView[]>;
  listRetailers(): Promise<CatalogRetailerDto[]>;
  listStores(city?: string): Promise<CatalogStoreDto[]>;
  searchProducts(query: string, retailerCodes: readonly string[], limit: number): Promise<ProductView[]>;
  productById(productId: string): Promise<ProductView | null>;
}

/** Минимальный контракт контекста пользователя. */
export interface UserContextPort {
  retailerCodesFor(userId: string): Promise<string[]>;
}

/** Минимальный контракт Prisma для импорта (позволяет подставить фейк в тесте). */
export interface CatalogDbPort {
  retailer: {
    findUnique(args: { where: { code: string } }): Promise<{ id: string; code: string } | null>;
    update(args: { where: { code: string }; data: Record<string, unknown> }): Promise<unknown>;
  };
  unit: {
    findMany(args: { select: { id: true; code: true } }): Promise<{ id: string; code: string }[]>;
  };
  ingredient: {
    findMany(args: { select: { id: true; code: true } }): Promise<{ id: string; code: string }[]>;
  };
  retailerProduct: {
    upsert(args: {
      where: { retailerId_externalProductId: { retailerId: string; externalProductId: string } };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
      select: { id: true };
    }): Promise<{ id: string }>;
  };
  productPrice: {
    updateMany(args: { where: { productId: string; isCurrent: boolean }; data: { isCurrent: boolean } }): Promise<unknown>;
    create(args: {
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
    }): Promise<unknown>;
  };
  productAvailability: {
    create(args: { data: { productId: string; status: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'; confirmed: boolean; sourceType: 'DEMO' | 'USER_IMPORT'; checkedAt: Date } }): Promise<unknown>;
  };
  ingredientProductLink: {
    upsert(args: {
      where: { ingredientId_productId: { ingredientId: string; productId: string } };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
      select: { id: true };
    }): Promise<{ id: string }>;
  };
  catalogSyncRun: {
    create(args: { data: Record<string, unknown>; select: { id: true } }): Promise<{ id: string }>;
    update(args: { where: { id: string }; data: Record<string, unknown> }): Promise<unknown>;
    findMany(args: {
      where: Record<string, unknown>;
      orderBy: { startedAt: 'desc' };
      take: number;
      include: { retailer: { select: { code: true; nameRu: true } } };
    }): Promise<
      {
        id: string;
        status: string;
        sourceType: string;
        productsSeen: number;
        pricesSeen: number;
        errorText: string | null;
        startedAt: Date;
        finishedAt: Date | null;
        retailer: { code: string; nameRu: string };
      }[]
    >;
  };
}

/** Товар в ответе API: к ProductView добавлены признаки свежести цены. */
export interface CatalogProductDto extends ProductView {
  /** Цена устарела/непригодна или имеет демо-происхождение. */
  priceStale: boolean;
  /** Демо-цена: её нельзя показывать как реальную цену сети. */
  isDemoCatalog: boolean;
  /** Возраст цены в часах (null — даты получения нет). */
  priceAgeHours: number | null;
  /** Пояснение на русском из доменной оценки свежести. */
  freshnessLabel: string;
}

export interface CatalogRetailerDto {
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
  /** Адаптера сети нет (публичного API с ключами у нас нет) — цены только из импорта. */
  autoSyncAvailable: false;
}

export interface CatalogStoreDto {
  id: string;
  retailerCode: string;
  retailerNameRu: string;
  externalStoreId: string;
  nameRu: string;
  city: string;
  region: string | null;
}

export interface CatalogSearchResultDto {
  items: CatalogProductDto[];
  total: number;
  limit: number;
  retailerCodes: string[];
  /** Ни одной реальной цены в выдаче: каталог демо или пуст. */
  isDemoCatalog: boolean;
}

export interface CatalogSyncRunDto {
  id: string;
  retailerCode: string;
  retailerNameRu: string;
  status: string;
  sourceType: string;
  productsSeen: number;
  pricesSeen: number;
  errorText: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface ImportRowError {
  line: number;
  message: string;
}

export interface CatalogImportResultDto {
  syncRunId: string;
  retailerCode: string;
  sourceType: 'DEMO' | 'USER_IMPORT';
  isDemoCatalog: boolean;
  linesTotal: number;
  productsImported: number;
  pricesImported: number;
  linksCreated: number;
  errors: ImportRowError[];
  notice: string;
}

/** Строка импорта после парсинга CSV/JSON (сырые значения из файла). */
interface RawRow {
  line: number;
  values: Record<string, unknown>;
}

interface ParsedRow {
  externalProductId: string;
  titleRu: string;
  brand: string | null;
  barcode: string | null;
  category: string;
  unitCode: string;
  packageQuantity: number;
  packageGrams: number | null;
  packageMl: number | null;
  priceKopecks: number | null;
  oldPriceKopecks: number | null;
  promoNote: string | null;
  availability: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' | null;
  ingredientCode: string | null;
  compositionRu: string | null;
}

const CSV_HEADER_ALIASES: Record<string, string> = {
  id: 'externalProductId',
  externalid: 'externalProductId',
  externalproductid: 'externalProductId',
  артикул: 'externalProductId',
  sku: 'externalProductId',
  name: 'titleRu',
  title: 'titleRu',
  naming: 'titleRu',
  наименование: 'titleRu',
  brand: 'brand',
  бренд: 'brand',
  barcode: 'barcode',
  штрихкод: 'barcode',
  category: 'category',
  категория: 'category',
  unit: 'unitCode',
  единица: 'unitCode',
  qty: 'packageQuantity',
  quantity: 'packageQuantity',
  количество: 'packageQuantity',
  grams: 'packageGrams',
  масса: 'packageGrams',
  weight: 'packageGrams',
  ml: 'packageMl',
  объём: 'packageMl',
  price: 'priceRub',
  цена: 'priceRub',
  oldprice: 'oldPriceRub',
  old_price: 'oldPriceRub',
  promo: 'promoNote',
  акция: 'promoNote',
  availability: 'availability',
  наличие: 'availability',
  ingredient: 'ingredientCode',
  ingredientcode: 'ingredientCode',
  продукт: 'ingredientCode',
  composition: 'compositionRu',
  состав: 'compositionRu',
};

/**
 * Каталог: публичные справочники сетей, поиск товаров по разрешённым сетям
 * и импорт прайса (CSV/JSON).
 *
 * Честность данных: адаптеров сетей у нас нет (публичного API с выданными ключами
 * нет), поэтому реальные цены появляются только через POST /catalog/import.
 * Каждая цена несёт sourceType и fetchedAt; устаревшая цена помечается priceStale,
 * демо-цена — isDemoCatalog. Ничего не «дорисовывается».
 */
@Injectable()
export class CatalogService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: CatalogDbPort,
    @Inject(CATALOG_REPOSITORY_TOKEN) private readonly catalog: CatalogRepositoryPort,
    @Inject(USER_CONTEXT_SERVICE_TOKEN) private readonly userContext: UserContextPort,
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditPort,
  ) {}

  // ─────────────────────────── Публичные справочники ───────────────────────────

  /** Сети и честное состояние их адаптеров. */
  async listRetailers(): Promise<{ retailers: CatalogRetailerDto[]; notice: string }> {
    const rows = await this.catalog.listRetailers();
    return {
      retailers: rows.map((row) => ({ ...row, autoSyncAvailable: false as const })),
      notice:
        'Автоматической синхронизации нет: у сетей нет публичного API с выданными нам ключами. ' +
        'Реальные цены загружаются импортом POST /catalog/import (format=CSV|JSON).',
    };
  }

  /** Магазины сети (для выбора точки выдачи), публично. */
  async listStores(city?: string): Promise<{ stores: CatalogStoreDto[]; city: string | null }> {
    const stores = await this.catalog.listStores(city);
    return { stores, city: city ?? null };
  }

  // ─────────────────────────── Поиск товаров (по сетям пользователя) ───────────────────────────

  async searchProducts(
    userId: string,
    query: string,
    limit: number,
  ): Promise<CatalogSearchResultDto> {
    const retailerCodes = await this.userContext.retailerCodesFor(userId);
    const rows = await this.catalog.searchProducts(query, retailerCodes, limit);
    const items = rows.map((row) => this.withFreshness(row));
    return {
      items,
      total: items.length,
      limit,
      retailerCodes,
      isDemoCatalog: items.some((item) => item.sourceType === 'DEMO'),
    };
  }

  async productById(userId: string, productId: string): Promise<CatalogProductDto> {
    const row = await this.catalog.productById(productId);
    if (!row) throw notFound('Товар не найден в каталоге');

    // Товар должен относиться к сети, которую пользователь рассматривает.
    const allowed = new Set(await this.userContext.retailerCodesFor(userId));
    if (!allowed.has(row.retailerCode)) {
      throw notFound('Товар не найден в выбранных вами магазинах');
    }
    return this.withFreshness(row);
  }

  // ─────────────────────────── Импорт прайса (ADMIN) ───────────────────────────

  /**
   * Импорт товаров и цен из файла сети. Строки с ошибками не «съедают» остальные:
   * они собираются в errors[] с номером строки, валидные импортируются.
   */
  async importCatalog(input: CatalogImportInput, actorUserId: string): Promise<CatalogImportResultDto> {
    const retailer = await this.db.retailer.findUnique({ where: { code: input.retailerCode } });
    if (!retailer) throw notFound(`Сеть «${input.retailerCode}» не найдена`);

    const sourceType = input.asDemo ? 'DEMO' : 'USER_IMPORT';
    const run = await this.db.catalogSyncRun.create({
      data: { retailerId: retailer.id, status: 'RUNNING', sourceType },
      select: { id: true },
    });

    const errors: ImportRowError[] = [];
    let raw: RawRow[];
    try {
      raw = this.readRows(input);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.failRun(run.id, retailer.code, message);
      throw unprocessable('Файл импорта не разобран', { syncRunId: run.id, reason: message });
    }

    const unitsById = new Map((await this.db.unit.findMany({ select: { id: true, code: true } })).map((u) => [u.code, u.id]));
    const ingredientsByCode = new Map(
      (await this.db.ingredient.findMany({ select: { id: true, code: true } })).map((i) => [i.code, i.id]),
    );

    let products = 0;
    let prices = 0;
    let links = 0;
    const now = new Date();

    try {
      for (const rawRow of raw) {
        const parsed = this.parseRow(rawRow, errors);
        if (!parsed) continue;

        const unitId = unitsById.get(parsed.unitCode);
        if (!unitId) {
          errors.push({ line: rawRow.line, message: `Неизвестная единица измерения «${parsed.unitCode}»: добавьте её в справочник Unit` });
          continue;
        }

        const product = await this.db.retailerProduct.upsert({
          where: { retailerId_externalProductId: { retailerId: retailer.id, externalProductId: parsed.externalProductId } },
          create: {
            retailerId: retailer.id,
            externalProductId: parsed.externalProductId,
            titleRu: parsed.titleRu,
            brand: parsed.brand,
            barcode: parsed.barcode,
            category: parsed.category,
            unitId,
            packageQuantity: parsed.packageQuantity,
            packageGrams: parsed.packageGrams,
            packageMl: parsed.packageMl,
            compositionRu: parsed.compositionRu,
            compositionKnown: parsed.compositionRu !== null,
            nutritionKnown: false,
            allergensKnown: false,
            sourceType,
            sourceName: input.sourceName,
          },
          update: {
            titleRu: parsed.titleRu,
            brand: parsed.brand,
            barcode: parsed.barcode,
            category: parsed.category,
            unitId,
            packageQuantity: parsed.packageQuantity,
            packageGrams: parsed.packageGrams,
            packageMl: parsed.packageMl,
            compositionRu: parsed.compositionRu,
            compositionKnown: parsed.compositionRu !== null,
            sourceType,
            sourceName: input.sourceName,
            isActive: true,
          },
          select: { id: true },
        });
        products += 1;

        if (parsed.priceKopecks !== null) {
          // Старые «текущие» цены помечаются неактуальными: история сохраняется.
          await this.db.productPrice.updateMany({
            where: { productId: product.id, isCurrent: true },
            data: { isCurrent: false },
          });
          await this.db.productPrice.create({
            data: {
              productId: product.id,
              priceKopecks: parsed.priceKopecks,
              oldPriceKopecks: parsed.oldPriceKopecks,
              discountPercent:
                parsed.oldPriceKopecks !== null && parsed.oldPriceKopecks > parsed.priceKopecks
                  ? Math.round(((parsed.oldPriceKopecks - parsed.priceKopecks) / parsed.oldPriceKopecks) * 100)
                  : null,
              promoNote: parsed.promoNote,
              sourceType,
              sourceName: input.sourceName,
              fetchedAt: now,
              staleAfterHours: input.asDemo ? PRICE_FRESHNESS.demoStaleAfterHours : PRICE_FRESHNESS.defaultStaleAfterHours,
              isCurrent: true,
            },
          });
          prices += 1;
        }

        if (parsed.availability) {
          await this.db.productAvailability.create({
            data: {
              productId: product.id,
              status: parsed.availability,
              confirmed: !input.asDemo,
              sourceType,
              checkedAt: now,
            },
          });
        }

        if (parsed.ingredientCode) {
          const ingredientId = ingredientsByCode.get(parsed.ingredientCode);
          if (!ingredientId) {
            errors.push({ line: rawRow.line, message: `Ингредиент «${parsed.ingredientCode}» не найден в справочнике: связь не создана` });
          } else {
            const created = await this.db.ingredientProductLink.upsert({
              where: { ingredientId_productId: { ingredientId, productId: product.id } },
              create: { ingredientId, productId: product.id, matchScore: 1, note: `импорт: ${input.sourceName}` },
              update: { note: `импорт: ${input.sourceName}` },
              select: { id: true },
            });
            links += created.id ? 1 : 0;
          }
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.failRun(run.id, retailer.code, message);
      throw unprocessable(`Импорт прерван: ${message}`, { syncRunId: run.id, importedBeforeFailure: products });
    }

    if (products === 0) {
      await this.db.catalogSyncRun.update({
        where: { id: run.id },
        data: {
          status: 'FAILED',
          finishedAt: new Date(),
          productsSeen: 0,
          pricesSeen: 0,
          errorText: `Валидных строк нет: ${errors.length}`,
        },
      });
      await this.db.retailer.update({ where: { code: retailer.code }, data: { syncStatus: 'FAILED' } });
      throw unprocessable('В импорте нет ни одной валидной строки', { syncRunId: run.id, errors: errors.slice(0, 50) });
    }

    await this.db.catalogSyncRun.update({
      where: { id: run.id },
      data: { status: 'SUCCEEDED', finishedAt: new Date(), productsSeen: raw.length, pricesSeen: prices },
    });
    await this.db.retailer.update({
      where: { code: retailer.code },
      data: { lastSyncAt: now, syncStatus: 'SUCCEEDED' },
    });

    await this.audit.record({
      actorUserId,
      action: 'catalog.import',
      entity: 'CatalogSyncRun',
      entityId: run.id,
      meta: {
        retailerCode: retailer.code,
        format: input.format,
        sourceType,
        linesTotal: raw.length,
        productsImported: products,
        pricesImported: prices,
        linksCreated: links,
        rowErrors: errors.length,
      },
    });

    return {
      syncRunId: run.id,
      retailerCode: retailer.code,
      sourceType,
      isDemoCatalog: input.asDemo,
      linesTotal: raw.length,
      productsImported: products,
      pricesImported: prices,
      linksCreated: links,
      errors,
      notice: input.asDemo
        ? 'Импортированы демонстрационные данные: цены помечены sourceType=DEMO и не показываются как реальные.'
        : `Цены импортированы (sourceType=USER_IMPORT, источник «${input.sourceName}»). Актуальность: ${PRICE_FRESHNESS.defaultStaleAfterHours} ч.`,
    };
  }

  /** История импортов и честных отказов синхронизации. */
  async syncRuns(retailerCode?: string): Promise<CatalogSyncRunDto[]> {
    const rows = await this.db.catalogSyncRun.findMany({
      where: retailerCode ? { retailer: { code: retailerCode } } : {},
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

  // ─────────────────────────── Данные для доменных расчётов (использует recipes) ───────────────────────────

  loadUnits(): Promise<Map<string, UnitView>> {
    return this.catalog.loadUnits();
  }

  loadIngredients(ingredientIds?: string[]): Promise<Map<string, IngredientView>> {
    return this.catalog.loadIngredients(ingredientIds);
  }

  loadRecipes(options: { ids?: string[]; publishedOnly?: boolean } = {}): Promise<RecipeView[]> {
    return this.catalog.loadRecipes(options);
  }

  // ─────────────────────────── Служебное ───────────────────────────

  /**
   * Честная оценка свежести цены через доменную функцию evaluateFreshness:
   * демо-данные помечаются всегда, возраст считается от fetchedAt.
   */
  private withFreshness(row: ProductView): CatalogProductDto {
    const isDemoCatalog = row.sourceType === 'DEMO';
    if (row.priceKopecks === null || row.priceFetchedAt === null) {
      return { ...row, priceStale: true, isDemoCatalog, priceAgeHours: null, freshnessLabel: 'цены нет' };
    }

    const info = evaluateFreshness(
      new Date(row.priceFetchedAt),
      new Date(),
      row.sourceType as SourceType,
      row.staleAfterHours,
    );
    return {
      ...row,
      priceStale: !info.usable || info.state === 'STALE' || isDemoCatalog,
      isDemoCatalog,
      priceAgeHours: info.ageHours,
      freshnessLabel: info.labelRu,
    };
  }

  private async failRun(runId: string, retailerCode: string, errorText: string): Promise<void> {
    await this.db.catalogSyncRun.update({
      where: { id: runId },
      data: { status: 'FAILED', finishedAt: new Date(), errorText },
    });
    await this.db.retailer.update({ where: { code: retailerCode }, data: { syncStatus: 'FAILED' } });
  }

  /** Base64 → строки CSV/JSON либо уже распарсенные rows из тела запроса. */
  private readRows(input: CatalogImportInput): RawRow[] {
    if (input.rows && input.rows.length > 0) {
      return input.rows.map((values, index) => ({ line: index + 1, values }));
    }
    if (!input.dataBase64) {
      throw badRequest('Нужен файл (dataBase64) либо готовые строки rows');
    }

    const text = Buffer.from(input.dataBase64, 'base64').toString('utf8').replace(/^\uFEFF/, '');
    if (input.format === 'JSON') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw badRequest('JSON не разобран: проверьте кодировку UTF-8 и синтаксис');
      }
      const list = Array.isArray(parsed) ? parsed : (parsed as { rows?: unknown[] })?.rows;
      if (!Array.isArray(list)) throw badRequest('Ожидался массив объектов или { rows: [...] }');
      return list.map((values, index) => ({ line: index + 1, values: (values ?? {}) as Record<string, unknown> }));
    }

    const lines = text.split(/\r\n|\n|\r/);
    while (lines.length > 0 && lines[lines.length - 1]?.trim() === '') lines.pop();
    if (lines.length < 2) throw badRequest('CSV пуст: нужен заголовок и хотя бы одна строка данных');

    const header = this.splitCsv(lines[0] ?? '').map((cell) => CSV_HEADER_ALIASES[cell.trim().toLowerCase()] ?? cell.trim());
    return lines.slice(1).map((line, index) => {
      const cells = this.splitCsv(line);
      const values: Record<string, unknown> = {};
      header.forEach((key, column) => {
        values[key] = cells[column] ?? '';
      });
      return { line: index + 2, values };
    });
  }

  /** Простой CSV-разбор: кавычки и экранированные кавычки поддерживаются. */
  private splitCsv(line: string): string[] {
    const cells: string[] = [];
    let current = '';
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i];
      if (quoted) {
        if (char === '"') {
          if (line[i + 1] === '"') {
            current += '"';
            i += 1;
          } else {
            quoted = false;
          }
        } else {
          current += char;
        }
        continue;
      }
      if (char === '"') {
        quoted = true;
      } else if (char === ',') {
        cells.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    cells.push(current);
    return cells.map((cell) => cell.trim());
  }

  /**
   * Приведение строки к импортируемой. Возвращает null и пишет ошибку в errors[],
   * чтобы битая строка не мешала импорту остальных.
   */
  private parseRow(raw: RawRow, errors: ImportRowError[]): ParsedRow | null {
    const v = raw.values;
    const text = (key: string): string | null => {
      const value = v[key];
      if (value === null || value === undefined) return null;
      const s = String(value).trim();
      return s.length > 0 ? s : null;
    };

    const externalProductId = text('externalProductId');
    const titleRu = text('titleRu');
    if (!externalProductId) {
      errors.push({ line: raw.line, message: 'Нет артикула (id/артикул/sku): строка пропущена' });
      return null;
    }
    if (!titleRu) {
      errors.push({ line: raw.line, message: `Артикул ${externalProductId}: нет названия товара` });
      return null;
    }

    const quantityRaw = v['packageQuantity'];
    const packageQuantity = num(quantityRaw, 0);
    if (!(packageQuantity > 0)) {
      errors.push({ line: raw.line, message: `Артикул ${externalProductId}: количество в упаковке должно быть больше 0` });
      return null;
    }

    // Цена: рубли с дробью или копейки (ключ priceKopecks). Отрицательная — ошибка строки.
    let priceKopecks: number | null = null;
    const kopecksRaw = v['priceKopecks'];
    if (kopecksRaw !== undefined && kopecksRaw !== null && String(kopecksRaw).trim() !== '') {
      const kopecks = num(kopecksRaw, Number.NaN);
      if (!Number.isFinite(kopecks) || kopecks < 0) {
        errors.push({ line: raw.line, message: `Артикул ${externalProductId}: некорректная цена` });
        return null;
      }
      priceKopecks = toInt(kopecks, 0);
    } else {
      const rub = num(v['priceRub'], Number.NaN);
      if (Number.isFinite(rub)) {
        if (rub < 0) {
          errors.push({ line: raw.line, message: `Артикул ${externalProductId}: цена меньше нуля` });
          return null;
        }
        priceKopecks = Math.round(rub * 100);
      }
    }

    let oldPriceKopecks: number | null = null;
    const oldRub = num(v['oldPriceRub'], Number.NaN);
    if (Number.isFinite(oldRub) && oldRub > 0) oldPriceKopecks = Math.round(oldRub * 100);

    const availabilityRaw = text('availability');
    const availabilityMap: Record<string, 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK'> = {
      in_stock: 'IN_STOCK',
      instock: 'IN_STOCK',
      есть: 'IN_STOCK',
      low_stock: 'LOW_STOCK',
      мало: 'LOW_STOCK',
      out_of_stock: 'OUT_OF_STOCK',
      нет: 'OUT_OF_STOCK',
    };
    const availability = availabilityRaw ? (availabilityMap[availabilityRaw.toLowerCase()] ?? null) : null;

    return {
      externalProductId,
      titleRu,
      brand: text('brand'),
      barcode: text('barcode'),
      category: text('category') ?? 'ПРОЧЕЕ',
      unitCode: text('unitCode') ?? 'шт',
      packageQuantity,
      packageGrams: Number.isFinite(num(v['packageGrams'], Number.NaN)) ? toInt(v['packageGrams'], 0) : null,
      packageMl: Number.isFinite(num(v['packageMl'], Number.NaN)) ? toInt(v['packageMl'], 0) : null,
      priceKopecks,
      oldPriceKopecks,
      promoNote: text('promoNote'),
      availability,
      ingredientCode: text('ingredientCode'),
      compositionRu: text('compositionRu'),
    };
  }

  /** Для Swagger/отладки: человекочитаемое состояние свежести цены товара. */
  priceFreshnessLabel(row: CatalogProductDto): string {
    return row.freshnessLabel;
  }
}
