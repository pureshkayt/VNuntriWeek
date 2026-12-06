/**
 * Fixture-справочники для интеграционных тестов.
 *
 * Честное оформление: тестовая БД nutriweek_test поднимается «голой» (только миграции),
 * поэтому справочные строки, без которых эндпоинты `/reference/*` и шаги онбординга не работают,
 * загружаются тестом напрямую через Prisma в beforeAll. Значения взяты из prisma/seed-data.ts
 * (те же коды иNutrition, что использует реальный seed), чтобы тест не «придумывал» справочник.
 * Если в тестовой БД уже загружено семя — upsert ничего не ломает, id остаются теми же.
 */
import type { PrismaService } from '../../../src/common/db/prisma.service.js';

const UNITS = [
  { code: 'g', nameRu: 'грамм', kind: 'MASS' as const, gramsEquivalent: 1, mlEquivalent: null },
  { code: 'kg', nameRu: 'килограмм', kind: 'MASS' as const, gramsEquivalent: 1000, mlEquivalent: null },
  { code: 'ml', nameRu: 'миллилитр', kind: 'VOLUME' as const, gramsEquivalent: null, mlEquivalent: 1 },
  { code: 'pcs', nameRu: 'штука', kind: 'PIECE' as const, gramsEquivalent: null, mlEquivalent: null },
];

const ALLERGENS = [
  { code: 'milk_lactose', nameRu: 'Молоко и лактоза' },
  { code: 'gluten_wheat', nameRu: 'Глютен (пшеница, рожь, ячмень, овёс)' },
  { code: 'egg', nameRu: 'Яйцо' },
  { code: 'sesame', nameRu: 'Кунжут' },
];

const RESTRICTIONS = [
  { code: 'vegetarian', nameRu: 'Вегетарианство', kind: 'VEGETARIAN' as const, isHard: true },
  { code: 'vegan', nameRu: 'Веганство', kind: 'VEGAN' as const, isHard: true },
  { code: 'lactose_free', nameRu: 'Без лактозы', kind: 'INTOLERANCE' as const, isHard: true },
  { code: 'gluten_free', nameRu: 'Без глютена', kind: 'INTOLERANCE' as const, isHard: true },
  { code: 'low_salt', nameRu: 'Мало соли', kind: 'MEDICAL' as const, isHard: false },
];

const EQUIPMENT = [
  { code: 'skillet', nameRu: 'Сковорода' },
  { code: 'saucepan', nameRu: 'Кастрюля' },
  { code: 'oven', nameRu: 'Духовка' },
  { code: 'knife', nameRu: 'Нож' },
];

const TAGS = [
  { code: 'high_protein', nameRu: 'Высокий белок' },
  { code: 'quick', nameRu: 'Быстро (до 30 минут)' },
  { code: 'budget', nameRu: 'Бюджетно' },
];

const INGREDIENTS = [
  {
    code: 'oat_flakes', nameRu: 'Овсяные хлопья', category: 'grains', storageClass: 'DRY_GOODS' as const, unit: 'g',
    nutrition: { kcal: 379, proteinG: 13.1, fatG: 6.2, carbsG: 61.4, confidence: 'EXACT' as const },
  },
  {
    code: 'buckwheat', nameRu: 'Гречка', category: 'grains', storageClass: 'DRY_GOODS' as const, unit: 'g',
    nutrition: { kcal: 343, proteinG: 12.6, fatG: 3.3, carbsG: 68.0, confidence: 'EXACT' as const },
  },
  {
    code: 'rice_white', nameRu: 'Рис белый', category: 'grains', storageClass: 'DRY_GOODS' as const, unit: 'g',
    nutrition: { kcal: 358, proteinG: 6.7, fatG: 0.7, carbsG: 79.7, confidence: 'ESTIMATED' as const },
  },
  {
    code: 'potato', nameRu: 'Картофель', category: 'vegetables', storageClass: 'FRESH_PRODUCE' as const, unit: 'g',
    nutrition: { kcal: 76, proteinG: 2.0, fatG: 0.4, carbsG: 16.9, confidence: 'EXACT' as const },
  },
  {
    code: 'milk_25', nameRu: 'Молоко 2.5%', category: 'dairy', storageClass: 'DAIRY' as const, unit: 'ml',
    nutrition: { kcal: 52, proteinG: 2.8, fatG: 2.5, carbsG: 4.7, confidence: 'EXACT' as const },
  },
  {
    code: 'egg_chicken', nameRu: 'Яйцо куриное', category: 'eggs', storageClass: 'DAIRY' as const, unit: 'pcs',
    nutrition: { kcal: 143, proteinG: 12.7, fatG: 9.9, carbsG: 0.7, confidence: 'EXACT' as const },
  },
  {
    code: 'chicken_fillet', nameRu: 'Филе куриной грудки', category: 'meat_poultry', storageClass: 'MEAT_FISH' as const, unit: 'g',
    nutrition: { kcal: 110, proteinG: 23.6, fatG: 1.9, carbsG: 0.0, confidence: 'EXACT' as const },
  },
  {
    code: 'sesame_seeds', nameRu: 'Семена кунжута', category: 'nuts', storageClass: 'DRY_GOODS' as const, unit: 'g',
    nutrition: { kcal: 573, proteinG: 17.7, fatG: 48.3, carbsG: 23.4, confidence: 'EXACT' as const },
  },
];

const RETAILERS = [
  {
    code: 'magnit', nameRu: 'Магнит', adapterKey: 'magnit',
    deliveryFeeKopecks: 14900, minOrderKopecks: 50000, deliveryAvailable: true,
    stores: [{ externalStoreId: 'mgn-test-001', nameRu: 'Магнит тестовый', city: 'Москва' }],
  },
  { code: 'yarche', nameRu: 'Ярче', adapterKey: 'yarche', deliveryFeeKopecks: null, minOrderKopecks: null, deliveryAvailable: false, stores: [] },
];

export interface ReferenceFixtures {
  units: Record<string, string>;
  allergens: Record<string, string>;
  restrictions: Record<string, string>;
  equipment: Record<string, string>;
  tags: Record<string, string>;
  ingredients: Record<string, string>;
  retailers: Record<string, string>;
  retailerStores: Record<string, string>;
}

export async function loadReferenceFixtures(db: PrismaService): Promise<ReferenceFixtures> {
  const units: Record<string, string> = {};
  for (const unit of UNITS) {
    const row = await db.unit.upsert({
      where: { code: unit.code },
      create: { code: unit.code, nameRu: unit.nameRu, kind: unit.kind, gramsEquivalent: unit.gramsEquivalent, mlEquivalent: unit.mlEquivalent },
      update: { nameRu: unit.nameRu, kind: unit.kind, gramsEquivalent: unit.gramsEquivalent, mlEquivalent: unit.mlEquivalent },
    });
    units[row.code] = row.id;
  }

  const allergens: Record<string, string> = {};
  for (const allergen of ALLERGENS) {
    const row = await db.allergen.upsert({
      where: { code: allergen.code },
      create: allergen,
      update: { nameRu: allergen.nameRu },
    });
    allergens[row.code] = row.id;
  }

  const restrictions: Record<string, string> = {};
  for (const restriction of RESTRICTIONS) {
    const row = await db.dietaryRestriction.upsert({
      where: { code: restriction.code },
      create: restriction,
      update: { nameRu: restriction.nameRu, kind: restriction.kind, isHard: restriction.isHard },
    });
    restrictions[row.code] = row.id;
  }

  const equipment: Record<string, string> = {};
  for (const item of EQUIPMENT) {
    const row = await db.equipment.upsert({ where: { code: item.code }, create: item, update: { nameRu: item.nameRu } });
    equipment[row.code] = row.id;
  }

  const tags: Record<string, string> = {};
  for (const item of TAGS) {
    const row = await db.tag.upsert({ where: { code: item.code }, create: item, update: { nameRu: item.nameRu } });
    tags[row.code] = row.id;
  }

  const ingredients: Record<string, string> = {};
  for (const item of INGREDIENTS) {
    const row = await db.ingredient.upsert({
      where: { code: item.code },
      create: {
        code: item.code,
        nameRu: item.nameRu,
        category: item.category,
        storageClass: item.storageClass,
        defaultUnitId: units[item.unit],
        nutritionKnown: true,
        compositionKnown: true,
        nutrition: {
          create: {
            perBase: 100,
            kcal: item.nutrition.kcal,
            proteinG: item.nutrition.proteinG,
            fatG: item.nutrition.fatG,
            carbsG: item.nutrition.carbsG,
            confidence: item.nutrition.confidence,
            sourceName: 'Фикстура интеграционных тестов (значения из prisma/seed-data.ts)',
          },
        },
      },
      update: {
        nameRu: item.nameRu,
        category: item.category,
        storageClass: item.storageClass,
        defaultUnitId: units[item.unit],
        nutritionKnown: true,
        nutrition: {
          upsert: {
            create: {
              perBase: 100,
              kcal: item.nutrition.kcal,
              proteinG: item.nutrition.proteinG,
              fatG: item.nutrition.fatG,
              carbsG: item.nutrition.carbsG,
              confidence: item.nutrition.confidence,
              sourceName: 'Фикстура интеграционных тестов (значения из prisma/seed-data.ts)',
            },
            update: {
              kcal: item.nutrition.kcal,
              proteinG: item.nutrition.proteinG,
              fatG: item.nutrition.fatG,
              carbsG: item.nutrition.carbsG,
              confidence: item.nutrition.confidence,
            },
          },
        },
      },
    });
    ingredients[row.code] = row.id;
  }

  const retailers: Record<string, string> = {};
  const retailerStores: Record<string, string> = {};
  for (const retailer of RETAILERS) {
    const row = await db.retailer.upsert({
      where: { code: retailer.code },
      create: {
        code: retailer.code,
        nameRu: retailer.nameRu,
        adapterKey: retailer.adapterKey,
        providerKind: 'DEMO',
        deliveryFeeKopecks: retailer.deliveryFeeKopecks,
        minOrderKopecks: retailer.minOrderKopecks,
        deliveryAvailable: retailer.deliveryAvailable,
        isActive: true,
      },
      update: {
        nameRu: retailer.nameRu,
        adapterKey: retailer.adapterKey,
        deliveryFeeKopecks: retailer.deliveryFeeKopecks,
        minOrderKopecks: retailer.minOrderKopecks,
        deliveryAvailable: retailer.deliveryAvailable,
        isActive: true,
      },
    });
    retailers[row.code] = row.id;

    for (const store of retailer.stores) {
      const storeRow = await db.retailerStore.upsert({
        where: { retailerId_externalStoreId: { retailerId: row.id, externalStoreId: store.externalStoreId } },
        create: { retailerId: row.id, externalStoreId: store.externalStoreId, nameRu: store.nameRu, city: store.city },
        update: { nameRu: store.nameRu, city: store.city, isActive: true },
      });
      retailerStores[`${retailer.code}/${store.externalStoreId}`] = storeRow.id;
    }
  }

  return { units, allergens, restrictions, equipment, tags, ingredients, retailers, retailerStores };
}
