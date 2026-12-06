/**
 * NutriWeek — загрузчик seed-данных в PostgreSQL.
 *
 * Идемпотентность: каждая строка upsert-ится по своему уникальному ключу
 * (code / slug / composite unique), поэтому повторный запуск не создаёт
 * дублей и не ломает существующие данные — он приводит их к состоянию,
 * описанному в seed-data.ts.
 *
 * ВАЖНО О ЦЕНАХ: каталог в seed-data.ts — ДЕМОНСТРАЦИОННЫЙ. Это не цены
 * Магнит / Ярче / Пятёрочка / Самокат, а подобранные по порядку величин
 * розничные значения (ориентир 2026 г.) для расчётов оптимизатора и тестов.
 * Все позиции каталога записываются с sourceType = DEMO и
 * sourceName = "DEMO-каталог NutriWeek", чтобы их нельзя было принять за
 * реальные данные сетей.
 *
 * Порядок загрузки важен из-за FK: справочники → ингредиенты → рецепты →
 * сети/магазины → товары → цены/наличие/нутриенты/аллергены → связи
 * «ингредиент ↔ товар».
 *
 * Запуск:  npm run db:seed   (или npx tsx prisma/seed.ts)
 */

import 'dotenv/config';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../src/generated/prisma/client.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { loadConfig } from '../src/common/config/env.js';
import {
  allergens,
  equipment,
  ingredients,
  products,
  recipes,
  retailers,
  restrictions,
  tags,
  units,
} from './seed-data.js';

/**
 * Prisma 7 требует драйвер-адаптер (как в src/common/db/prisma.service.ts).
 * Окружение читаем через ту же схему, что и приложение: если DATABASE_URL нет,
 * падаем сразу с понятным сообщением.
 */
const config = loadConfig();

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_CONNECTION_LIMIT,
    ssl: config.DATABASE_SSL,
  }),
  log: [{ emit: 'stdout', level: 'warn' }, { emit: 'stdout', level: 'error' }],
});

/** Общее имя источника для всех демонстрационных строк каталога. */
const DEMO_SOURCE_NAME = 'DEMO-каталог NutriWeek';

// ───────────────────────────Вспомогательное──────────────────────────

/** Клиент внутри транзакции: все шаги seed работают через него. */
type Tx = Prisma.TransactionClient;

type Counts = Record<string, number>;

/** Счётчик строк для итогового отчёта. */
function bump(counts: Counts, key: string, n = 1): void {
  counts[key] = (counts[key] ?? 0) + n;
}

/**
 * Прочитать id строки справочника сразу после upsert по уникальному code.
 * Нужен для FK-связей следующих шагов; абстракция над самим upsert опущена
 * специально — сгенерированные Prisma-типы входа строже, чем общий делегат.
 */
async function readIdByCode(
  findUnique: (args: { where: { code: string }; select: { id: true } }) => Promise<{ id: string } | null>,
  code: string,
  label: string,
): Promise<string> {
  const saved = await findUnique({ where: { code }, select: { id: true } });
  if (!saved) throw new Error(`${label} ${code}: не удалось прочитать после upsert`);
  return saved.id;
}

/** Дробные значения храним как строку: Decimal принимает string без потерь. */
function dec(value: number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

// ───────────────────────────1. Справочники───────────────────────────

async function seedUnits(tx: Tx, counts: Counts): Promise<Map<string, string>> {
  const ids = new Map<string, string>();

  for (const u of units) {
    const data = {
      nameRu: u.nameRu,
      kind: u.kind as Prisma.UnitUncheckedCreateInput['kind'],
      gramsEquivalent: dec(u.gramsEquivalent),
      mlEquivalent: dec(u.mlEquivalent),
    };

    await tx.unit.upsert({
      where: { code: u.code },
      create: { ...data, code: u.code },
      update: data,
    });

    const id = await readIdByCode(tx.unit.findUnique.bind(tx.unit), u.code, 'unit');
    ids.set(u.code, id);
    bump(counts, 'units');
  }

  return ids;
}

async function seedAllergens(tx: Tx, counts: Counts): Promise<Map<string, string>> {
  const ids = new Map<string, string>();

  for (const a of allergens) {
    await tx.allergen.upsert({
      where: { code: a.code },
      create: { code: a.code, nameRu: a.nameRu },
      update: { nameRu: a.nameRu },
    });

    const id = await readIdByCode(tx.allergen.findUnique.bind(tx.allergen), a.code, 'allergen');
    ids.set(a.code, id);
    bump(counts, 'allergens');
  }

  return ids;
}

async function seedRestrictions(tx: Tx, counts: Counts): Promise<void> {
  for (const r of restrictions) {
    const data = {
      nameRu: r.nameRu,
      kind: r.kind as Prisma.DietaryRestrictionUncheckedCreateInput['kind'],
      isHard: r.isHard,
      description: r.description,
    };

    await tx.dietaryRestriction.upsert({
      where: { code: r.code },
      create: { ...data, code: r.code },
      update: data,
    });

    bump(counts, 'dietary_restrictions');
  }
}

async function seedTagsAndEquipment(
  tx: Tx,
  counts: Counts,
): Promise<{ tags: Map<string, string>; equipment: Map<string, string> }> {
  const tagIds = new Map<string, string>();
  const equipIds = new Map<string, string>();

  for (const t of tags) {
    await tx.tag.upsert({
      where: { code: t.code },
      create: { code: t.code, nameRu: t.nameRu },
      update: { nameRu: t.nameRu },
    });

    const id = await readIdByCode(tx.tag.findUnique.bind(tx.tag), t.code, 'tag');
    tagIds.set(t.code, id);
    bump(counts, 'tags');
  }

  for (const e of equipment) {
    await tx.equipment.upsert({
      where: { code: e.code },
      create: { code: e.code, nameRu: e.nameRu },
      update: { nameRu: e.nameRu },
    });

    const id = await readIdByCode(tx.equipment.findUnique.bind(tx.equipment), e.code, 'equipment');
    equipIds.set(e.code, id);
    bump(counts, 'equipment');
  }

  return { tags: tagIds, equipment: equipIds };
}

// ───────────────────────────2. Ингредиенты───────────────────────────

async function seedIngredients(
  tx: Tx,
  counts: Counts,
  unitIds: Map<string, string>,
  allergenIds: Map<string, string>,
): Promise<Map<string, string>> {
  const ids = new Map<string, string>();

  for (const ing of ingredients) {
    const defaultUnitId = unitIds.get(ing.defaultUnitCode);
    if (!defaultUnitId) throw new Error(`ingredient ${ing.code}: неизвестная единица ${ing.defaultUnitCode}`);

    const scalar = {
      nameRu: ing.nameRu,
      category: ing.category,
      storageClass: ing.storageClass as Prisma.IngredientUncheckedCreateInput['storageClass'],
      defaultUnitId,
      unitMassGrams: ing.unitMassGrams ?? null,
      isCompleteProtein: ing.isCompleteProtein,
      nutritionKnown: ing.nutrition !== null && ing.nutritionKnown,
      compositionKnown: ing.compositionKnown,
    };

    // Nutrition — relation-вложенность внутри upsert (PK = ingredientId).
    const nutrition = ing.nutrition
      ? {
          create: {
            perBase: 100,
            kcal: ing.nutrition.kcal,
            proteinG: dec(ing.nutrition.proteinG)!,
            fatG: dec(ing.nutrition.fatG)!,
            carbsG: dec(ing.nutrition.carbsG)!,
            fiberG: dec(ing.nutrition.fiberG),
            sugarG: dec(ing.nutrition.sugarG),
            saturatedFatG: dec(ing.nutrition.saturatedFatG),
            saltG: dec(ing.nutrition.saltG),
            confidence: ing.nutrition.confidence as 'EXACT' | 'ESTIMATED',
            sourceName: ing.nutrition.sourceName,
          },
          update: {
            perBase: 100,
            kcal: ing.nutrition.kcal,
            proteinG: dec(ing.nutrition.proteinG)!,
            fatG: dec(ing.nutrition.fatG)!,
            carbsG: dec(ing.nutrition.carbsG)!,
            fiberG: dec(ing.nutrition.fiberG),
            sugarG: dec(ing.nutrition.sugarG),
            saturatedFatG: dec(ing.nutrition.saturatedFatG),
            saltG: dec(ing.nutrition.saltG),
            confidence: ing.nutrition.confidence as 'EXACT' | 'ESTIMATED',
            sourceName: ing.nutrition.sourceName,
          },
        }
      : undefined;

    // В Prisma 7 `upsert` принимает create/update раздельно: у create вложенность
    // выглядит как { create: {...} }, у update — как { upsert: { create, update } }.
    const createArgs = nutrition ? { ...scalar, code: ing.code, nutrition: { create: nutrition.create } } : { ...scalar, code: ing.code };
    const updateArgs = nutrition ? { ...scalar, nutrition: { upsert: nutrition } } : scalar;

    await tx.ingredient.upsert({ where: { code: ing.code }, create: createArgs, update: updateArgs });

    const ingredientId = await readIdByCode(tx.ingredient.findUnique.bind(tx.ingredient), ing.code, 'ingredient');
    ids.set(ing.code, ingredientId);
    bump(counts, 'ingredients');
    if (nutrition) bump(counts, 'ingredient_nutrition');

    // Аллергены ингредиента: полный пересвязываемый набор.
    const rows = [
      ...ing.allergens.map((code) => ({ code, isPossibleTrace: false })),
      ...(ing.traceAllergens ?? []).map((code) => ({ code, isPossibleTrace: true })),
    ];

    await tx.ingredientAllergen.deleteMany({ where: { ingredientId } });
    for (const row of rows) {
      const allergenId = allergenIds.get(row.code);
      if (!allergenId) throw new Error(`ingredient ${ing.code}: неизвестный аллерген ${row.code}`);
      await tx.ingredientAllergen.create({
        data: { ingredientId, allergenId, isPossibleTrace: row.isPossibleTrace },
      });
      bump(counts, 'ingredient_allergens');
    }
  }

  return ids;
}

// ───────────────────────────3. Рецепты───────────────────────────────

async function seedRecipes(
  tx: Tx,
  counts: Counts,
  unitIds: Map<string, string>,
  ingredientIds: Map<string, string>,
  tagIds: Map<string, string>,
  equipmentIds: Map<string, string>,
): Promise<void> {
  for (const r of recipes) {
    const data = {
      titleRu: r.titleRu,
      descriptionRu: r.descriptionRu,
      category: r.category as Prisma.RecipeUncheckedCreateInput['category'],
      cuisine: r.cuisine,
      servingsDefault: r.servingsDefault,
      cookMinutes: r.cookMinutes,
      prepMinutes: r.prepMinutes,
      difficulty: r.difficulty as Prisma.RecipeUncheckedCreateInput['difficulty'],
      isVegetarian: r.isVegetarian,
      isVegan: r.isVegan,
    };

    await tx.recipe.upsert({
      where: { slug: r.slug },
      create: { ...data, slug: r.slug },
      update: data,
    });

    const recipe = await tx.recipe.findUnique({ where: { slug: r.slug }, select: { id: true } });
    if (!recipe) throw new Error(`recipe ${r.slug}: не удалось прочитать после upsert`);
    bump(counts, 'recipes');

    // Состав: пересоздаём целиком — количество и порядок важны для расчётов.
    await tx.recipeIngredient.deleteMany({ where: { recipeId: recipe.id } });
    let position = 0;
    for (const ri of r.ingredients) {
      const ingredientId = ingredientIds.get(ri.ingredientCode);
      if (!ingredientId) throw new Error(`recipe ${r.slug}: неизвестный ингредиент ${ri.ingredientCode}`);
      const unitId = unitIds.get(ri.unitCode);
      if (!unitId) throw new Error(`recipe ${r.slug}: неизвестная единица ${ri.unitCode}`);

      await tx.recipeIngredient.create({
        data: {
          recipeId: recipe.id,
          ingredientId,
          unitId,
          quantity: dec(ri.quantity)!,
          position: position++,
          isMain: ri.isMain ?? false,
          isOptional: ri.isOptional ?? false,
          note: ri.note ?? null,
          substituteGroup: ri.substituteGroup ?? null,
        },
      });
      bump(counts, 'recipe_ingredients');
    }

    // Шаги.
    await tx.recipeStep.deleteMany({ where: { recipeId: recipe.id } });
    let stepPos = 0;
    for (const s of r.steps) {
      await tx.recipeStep.create({
        data: { recipeId: recipe.id, position: stepPos++, textRu: s.textRu, minutes: s.minutes ?? null },
      });
      bump(counts, 'recipe_steps');
    }

    // Теги.
    await tx.recipeTag.deleteMany({ where: { recipeId: recipe.id } });
    for (const code of r.tags) {
      const tagId = tagIds.get(code);
      if (!tagId) throw new Error(`recipe ${r.slug}: неизвестный тег ${code}`);
      await tx.recipeTag.create({ data: { recipeId: recipe.id, tagId } });
      bump(counts, 'recipe_tags');
    }

    // Оборудование.
    await tx.recipeEquipment.deleteMany({ where: { recipeId: recipe.id } });
    for (const code of r.equipment) {
      const equipmentId = equipmentIds.get(code);
      if (!equipmentId) throw new Error(`recipe ${r.slug}: неизвестное оборудование ${code}`);
      await tx.recipeEquipment.create({ data: { recipeId: recipe.id, equipmentId } });
      bump(counts, 'recipe_equipment');
    }
  }
}

// ───────────────────────────4. Сети и магазины───────────────────────

async function seedRetailers(
  tx: Tx,
  counts: Counts,
): Promise<{ retailerIds: Map<string, string>; storeIds: Map<string, string> }> {
  const retailerIds = new Map<string, string>();
  const storeIds = new Map<string, string>(); // ключ: `${retailerCode}/${externalStoreId}`

  for (const r of retailers) {
    const retailerData = {
      nameRu: r.nameRu,
      adapterKey: r.adapterKey,
      providerKind: r.providerKind as Prisma.RetailerUncheckedCreateInput['providerKind'],
      baseUrl: r.baseUrl,
      requiresApiKey: r.requiresApiKey,
      deliveryFeeKopecks: r.deliveryFeeKopecks,
      minOrderKopecks: r.minOrderKopecks,
      deliveryAvailable: r.deliveryAvailable,
      isActive: true,
    };

    await tx.retailer.upsert({
      where: { code: r.code },
      create: { ...retailerData, code: r.code },
      update: retailerData,
    });

    const retailerId = await readIdByCode(tx.retailer.findUnique.bind(tx.retailer), r.code, 'retailer');
    retailerIds.set(r.code, retailerId);
    bump(counts, 'retailers');

    for (const s of r.stores) {
      const where = { retailerId_externalStoreId: { retailerId, externalStoreId: s.externalStoreId } };
      const data = {
        nameRu: s.nameRu,
        city: s.city,
        region: s.region ?? null,
        address: s.address ?? null,
        isActive: true,
      };

      await tx.retailerStore.upsert({
        where,
        create: { ...data, retailerId, externalStoreId: s.externalStoreId },
        update: data,
      });

      const store = await tx.retailerStore.findUnique({ where, select: { id: true } });
      if (!store) throw new Error(`store ${r.code}/${s.externalStoreId}: не удалось прочитать после upsert`);
      storeIds.set(`${r.code}/${s.externalStoreId}`, store.id);
      bump(counts, 'retailer_stores');
    }
  }

  return { retailerIds, storeIds };
}

// ───────────────────────────5. Каталог товаров───────────────────────

async function seedCatalog(
  tx: Tx,
  counts: Counts,
  unitIds: Map<string, string>,
  allergenIds: Map<string, string>,
  ingredientIds: Map<string, string>,
  retailerIds: Map<string, string>,
  storeIds: Map<string, string>,
): Promise<void> {
  for (const p of products) {
    const retailerId = retailerIds.get(p.retailerCode);
    if (!retailerId) throw new Error(`product ${p.externalProductId}: неизвестная сеть ${p.retailerCode}`);

    let storeId: string | null = null;
    if (p.storeExternalId) {
      storeId = storeIds.get(`${p.retailerCode}/${p.storeExternalId}`) ?? null;
      if (!storeId) {
        throw new Error(`product ${p.externalProductId}: неизвестный магазин ${p.retailerCode}/${p.storeExternalId}`);
      }
    }

    const unitId = unitIds.get(p.unitCode);
    if (!unitId) throw new Error(`product ${p.externalProductId}: неизвестная единица ${p.unitCode}`);

    const scalar = {
      retailerId,
      storeId,
      titleRu: p.titleRu,
      brand: p.brand,
      category: p.category,
      barcode: p.barcode,
      unitId,
      packageQuantity: dec(p.packageQuantity)!,
      packageGrams: p.packageGrams,
      packageMl: p.packageMl,
      compositionRu: p.compositionRu,
      compositionKnown: p.compositionKnown,
      nutritionKnown: p.nutrition !== null && p.nutritionKnown,
      allergensKnown: p.allergensKnown,
      sourceType: 'DEMO' as const,
      sourceName: DEMO_SOURCE_NAME,
      isActive: true,
    };

    const where = { retailerId_externalProductId: { retailerId, externalProductId: p.externalProductId } };

    await tx.retailerProduct.upsert({
      where,
      create: { ...scalar, externalProductId: p.externalProductId },
      update: scalar,
    });

    const product = await tx.retailerProduct.findUnique({ where, select: { id: true } });
    if (!product) throw new Error(`product ${p.externalProductId}: не удалось прочитать после upsert`);
    bump(counts, 'retailer_products');

    // Цена: одна актуальная строка на товар. Перед каждой записью помечаем
    // прежние неактуальными — так история цен сохраняется и не дублируется.
    await tx.productPrice.updateMany({
      where: { productId: product.id, isCurrent: true },
      data: { isCurrent: false },
    });
    await tx.productPrice.create({
      data: {
        productId: product.id,
        storeId,
        priceKopecks: p.priceKopecks,
        oldPriceKopecks: p.oldPriceKopecks ?? null,
        discountPercent: p.discountPercent ?? null,
        promoNote: p.promoNote ?? null,
        currency: 'RUB',
        regionCode: null,
        sourceType: 'DEMO',
        sourceName: DEMO_SOURCE_NAME,
        isCurrent: true,
      },
    });
    bump(counts, 'product_prices');

    // Наличие: одна актуальная строка на товар.
    await tx.productAvailability.deleteMany({ where: { productId: product.id } });
    await tx.productAvailability.create({
      data: {
        productId: product.id,
        storeId,
        status: p.availabilityStatus as 'UNKNOWN' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK',
        quantityHint: p.quantityHint ?? null,
        confirmed: false,
        sourceType: 'DEMO',
      },
    });
    bump(counts, 'product_availability');

    // Нутриенты товара.
    if (p.nutrition) {
      await tx.productNutrition.upsert({
        where: { productId: product.id },
        create: {
          productId: product.id,
          perBase: 100,
          kcal: p.nutrition.kcal,
          proteinG: dec(p.nutrition.proteinG)!,
          fatG: dec(p.nutrition.fatG)!,
          carbsG: dec(p.nutrition.carbsG)!,
          confidence: p.nutrition.confidence as 'EXACT' | 'ESTIMATED',
          sourceName: p.nutrition.sourceName,
        },
        update: {
          perBase: 100,
          kcal: p.nutrition.kcal,
          proteinG: dec(p.nutrition.proteinG)!,
          fatG: dec(p.nutrition.fatG)!,
          carbsG: dec(p.nutrition.carbsG)!,
          confidence: p.nutrition.confidence as 'EXACT' | 'ESTIMATED',
          sourceName: p.nutrition.sourceName,
        },
      });
      bump(counts, 'product_nutrition');
    } else {
      await tx.productNutrition.deleteMany({ where: { productId: product.id } });
    }

    // Аллергены товара.
    await tx.productAllergen.deleteMany({ where: { productId: product.id } });
    for (const code of p.allergens) {
      const allergenId = allergenIds.get(code);
      if (!allergenId) throw new Error(`product ${p.externalProductId}: неизвестный аллерген ${code}`);
      await tx.productAllergen.create({
        data: { productId: product.id, allergenId, confirmed: p.allergensKnown },
      });
      bump(counts, 'product_allergens');
    }

    // Связь «ингредиент ↔ товар» — то, по чему оптимизатор подбирает позиции.
    await tx.ingredientProductLink.deleteMany({ where: { productId: product.id } });
    if (p.ingredientCode) {
      const ingredientId = ingredientIds.get(p.ingredientCode);
      if (!ingredientId) throw new Error(`product ${p.externalProductId}: неизвестный ингредиент ${p.ingredientCode}`);
      await tx.ingredientProductLink.create({
        data: {
          ingredientId,
          productId: product.id,
          matchScore: dec(p.matchScore ?? 1)!,
          note: p.linkNote ?? null,
        },
      });
      bump(counts, 'ingredient_product_links');
    }
  }
}

// ───────────────────────────6. Проверки целостности─────────────────

/**
 * Проверяет seed-data.ts до обращения к БД: уникальность ключей и существование
 * всех code-ссылок. Дешевле упасть здесь с понятным сообщением, чем на FK в середине транзакции.
 */
function validateSeedData(): void {
  const problems: string[] = [];

  const uniqueCodes = (rows: { code: string }[], label: string) => {
    const seen = new Set<string>();
    for (const row of rows) {
      if (seen.has(row.code)) problems.push(`${label}: дублируется code ${row.code}`);
      seen.add(row.code);
    }
  };

  uniqueCodes(units, 'units');
  uniqueCodes(allergens, 'allergens');
  uniqueCodes(restrictions, 'restrictions');
  uniqueCodes(ingredients, 'ingredients');
  uniqueCodes(tags, 'tags');
  uniqueCodes(equipment, 'equipment');

  const slugs = new Set<string>();
  for (const r of recipes) {
    if (slugs.has(r.slug)) problems.push(`recipes: дублируется slug ${r.slug}`);
    slugs.add(r.slug);
  }

  const productKeys = new Set<string>();
  for (const p of products) {
    const key = `${p.retailerCode}/${p.externalProductId}`;
    if (productKeys.has(key)) problems.push(`products: дублируется ${key}`);
    productKeys.add(key);
  }

  const unitSet = new Set(units.map((u) => u.code));
  const allergenSet = new Set(allergens.map((a) => a.code));
  const ingredientSet = new Set(ingredients.map((i) => i.code));
  const tagSet = new Set(tags.map((t) => t.code));
  const equipmentSet = new Set(equipment.map((e) => e.code));
  const retailerSet = new Set(retailers.map((r) => r.code));

  for (const i of ingredients) {
    if (!unitSet.has(i.defaultUnitCode)) problems.push(`ingredient ${i.code}: единица ${i.defaultUnitCode}`);
    for (const a of [...i.allergens, ...(i.traceAllergens ?? [])]) {
      if (!allergenSet.has(a)) problems.push(`ingredient ${i.code}: аллерген ${a}`);
    }
  }

  for (const r of recipes) {
    for (const ri of r.ingredients) {
      if (!ingredientSet.has(ri.ingredientCode)) problems.push(`recipe ${r.slug}: ингредиент ${ri.ingredientCode}`);
      if (!unitSet.has(ri.unitCode)) problems.push(`recipe ${r.slug}: единица ${ri.unitCode}`);
    }
    for (const t of r.tags) if (!tagSet.has(t)) problems.push(`recipe ${r.slug}: тег ${t}`);
    for (const e of r.equipment) if (!equipmentSet.has(e)) problems.push(`recipe ${r.slug}: оборудование ${e}`);
  }

  const storeKeys = new Set<string>();
  for (const r of retailers) {
    for (const s of r.stores) storeKeys.add(`${r.code}/${s.externalStoreId}`);
  }

  for (const p of products) {
    if (!retailerSet.has(p.retailerCode)) problems.push(`product ${p.externalProductId}: сеть ${p.retailerCode}`);
    if (p.storeExternalId && !storeKeys.has(`${p.retailerCode}/${p.storeExternalId}`)) {
      problems.push(`product ${p.externalProductId}: магазин ${p.retailerCode}/${p.storeExternalId}`);
    }
    if (!unitSet.has(p.unitCode)) problems.push(`product ${p.externalProductId}: единица ${p.unitCode}`);
    for (const a of p.allergens) if (!allergenSet.has(a)) problems.push(`product ${p.externalProductId}: аллерген ${a}`);
    if (p.ingredientCode && !ingredientSet.has(p.ingredientCode)) {
      problems.push(`product ${p.externalProductId}: ингредиент ${p.ingredientCode}`);
    }
  }

  // Цены каталога обязаны быть помечены как демо — иначе их примут за реальные.
  for (const p of products) {
    if (p.nutrition && !p.nutrition.sourceName.startsWith('DEMO-')) {
      problems.push(`product ${p.externalProductId}: sourceName нутриентов не помечен как DEMO`);
    }
  }

  if (problems.length > 0) {
    throw new Error(`seed-data.ts не прошёл проверку:\n  ${problems.join('\n  ')}`);
  }
}

// ───────────────────────────7. main─────────────────────────────────

async function main(): Promise<void> {
  validateSeedData();

  const counts: Counts = {};

  // Всё в одной транзакции: либо seed загрузился целиком, либо ничего не изменилось.
  await prisma.$transaction(
    async (tx) => {
      const unitIds = await seedUnits(tx, counts);
      const allergenIds = await seedAllergens(tx, counts);
      await seedRestrictions(tx, counts);
      const { tags: tagIds, equipment: equipmentIds } = await seedTagsAndEquipment(tx, counts);
      const ingredientIds = await seedIngredients(tx, counts, unitIds, allergenIds);
      await seedRecipes(tx, counts, unitIds, ingredientIds, tagIds, equipmentIds);
      const { retailerIds, storeIds } = await seedRetailers(tx, counts);
      await seedCatalog(tx, counts, unitIds, allergenIds, ingredientIds, retailerIds, storeIds);
    },
    { maxWait: 10_000, timeout: 120_000 },
  );

  console.log('Seed загружен. Количество строк по таблицам:');
  for (const [table, n] of Object.entries(counts)) {
    console.log(`  ${table.padEnd(26)} ${n}`);
  }
  console.log(
    `\nПомните: цены каталога демонстрационные (sourceType=DEMO, sourceName="${DEMO_SOURCE_NAME}").`,
  );
}

main()
  .catch((error: unknown) => {
    console.error('Seed не загружен:', error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
