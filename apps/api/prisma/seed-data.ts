/**
 * NutriWeek — seed-данные (чистые данные, БЕЗ обращений к БД).
 *
 * ВНИМАНИЕ О ЦЕНАХ: раздел «Каталог» содержит ДЕМОНСТРАЦИОННЫЕ цены.
 * Это не данные сетей Магнит / Ярче / Пятёрочка / Самокат: они подобраны
 * по порядку величин розничных цен РФ (ориентир 2026 г.) и предназначены только
 * для расчётов оптимизатора корзины, тестов и демо-режима. Все строки каталога
 * помечены sourceType = DEMO и sourceName = "DEMO-каталог NutriWeek".
 *
 * Нутриенты ингредиентов: обобщённые таблицы пищевой ценности и типовые
 * этикетки. Внешняя сверка с базами (USDA, ГКУ) не выполнялась, поэтому такие
 * значения имеют confidence = ESTIMATED и sourceName
 * «Локальный справочник NutriWeek (не верифицирован)» либо
 * «Этикетки типовых производителей (обобщённые)». Выдуманных ссылок на
 * несуществующие справочники здесь намеренно нет.
 *
 * Структура типов намеренно «плоская» (code-ссылки вместо вложенных объектов),
 * чтобы seed.ts мог строить идемпотентные upsert-ы по уникальным code/slug.
 */

// ───────────────────────────────Типы────────────────────────────────

import usda from './usda-sr28.json' with { type: 'json' };
import { adaptations } from './medline-adaptations.js';

export interface UnitSeed {
  code: string;
  nameRu: string;
  kind: 'MASS' | 'VOLUME' | 'PIECE' | 'OTHER';
  /** 1 единица = gramsEquivalent граммов (null — если масса не определена). */
  gramsEquivalent: number | null;
  /** 1 единица = mlEquivalent мл (null — если объём не определён). */
  mlEquivalent: number | null;
}

export interface AllergenSeed {
  code: string;
  nameRu: string;
}

export interface RestrictionSeed {
  code: string;
  nameRu: string;
  kind: 'ALLERGY' | 'INTOLERANCE' | 'VEGETARIAN' | 'VEGAN' | 'RELIGIOUS' | 'PERSONAL_EXCLUSION' | 'MEDICAL';
  isHard: boolean;
  description: string;
}

export interface IngredientSeed {
  code: string;
  nameRu: string;
  category: string;
  storageClass: 'FRESH_PRODUCE' | 'DAIRY' | 'MEAT_FISH' | 'DRY_GOODS' | 'FROZEN' | 'CANNED' | 'CONDIMENTS' | 'OTHER';
  defaultUnitCode: string;
  /**
   * Справочная масса одной единицы измерения (г) для единиц без собственного
   * веса («шт», «piece»). Значения берутся из упаковки товара в каталоге,
   * чтобы спрос и размер упаковки считались согласованно.
   */
  unitMassGrams?: number | null;
  isCompleteProtein: boolean;
  /** true только если nutrition задана ниже. */
  nutritionKnown: boolean;
  /** true только если состав/аллергены подтверждены для этой позиции. */
  compositionKnown: boolean;
  /** КБЖУ на 100 г (для жидкостей — на 100 мл). null-поля means «не нормируем». */
  nutrition: {
    kcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    fiberG?: number | null;
    sugarG?: number | null;
    saturatedFatG?: number | null;
    saltG?: number | null;
    confidence: 'EXACT' | 'ESTIMATED';
    sourceName: string;
  } | null;
  /** code-аллергены, присутствующие в ингредиенте. */
  allergens: string[];
  /** следовое/возможное присутствие (не считаем подтверждённым). */
  traceAllergens?: string[];
}

export interface TagSeed {
  code: string;
  nameRu: string;
}

export interface EquipmentSeed {
  code: string;
  nameRu: string;
}

export interface RecipeIngredientSeed {
  ingredientCode: string;
  unitCode: string;
  /** Количество на 1 порцию исходной рецептуры. */
  quantity: number;
  isMain?: boolean;
  isOptional?: boolean;
  note?: string | null;
  substituteGroup?: string | null;
}

export interface RecipeStepSeed {
  textRu: string;
  minutes?: number | null;
}

export interface RecipeSeed {
  slug: string;
  titleRu: string;
  descriptionRu: string;
  category: 'BREAKFAST' | 'SOUP' | 'SALAD' | 'MAIN' | 'SIDE' | 'SNACK' | 'DESSERT' | 'SAUCE' | 'DRINK';
  cuisine: string;
  servingsDefault: number;
  cookMinutes: number;
  prepMinutes: number;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  isVegetarian: boolean;
  isVegan: boolean;
  ingredients: RecipeIngredientSeed[];
  steps: RecipeStepSeed[];
  tags: string[];
  equipment: string[];
}

export interface StoreSeed {
  externalStoreId: string;
  nameRu: string;
  city: string;
  region?: string | null;
  address?: string | null;
}

export interface RetailerSeed {
  code: string;
  nameRu: string;
  adapterKey: string;
  providerKind: 'DEMO' | 'OFFICIAL_API' | 'PARTNER_API' | 'USER_IMPORT' | 'MANUAL' | 'DERIVED';
  baseUrl: string | null;
  requiresApiKey: boolean;
  deliveryFeeKopecks: number | null;
  minOrderKopecks: number | null;
  deliveryAvailable: boolean;
  stores: StoreSeed[];
}

export interface ProductSeed {
  /** Уникален в пределах сети (retailerId + externalProductId). */
  externalProductId: string;
  retailerCode: string;
  /** null — сеть без конкретики по магазину (витрина доставки). */
  storeExternalId?: string | null;
  titleRu: string;
  brand: string | null;
  category: string;
  barcode: string | null;
  unitCode: string;
  /** Количество единиц измерения в упаковке. */
  packageQuantity: number;
  packageGrams: number | null;
  packageMl: number | null;
  compositionRu: string | null;
  compositionKnown: boolean;
  nutritionKnown: boolean;
  allergensKnown: boolean;
  /** ДЕМОНСТРАЦИОННАЯ цена, копейки. */
  priceKopecks: number;
  oldPriceKopecks?: number | null;
  discountPercent?: number | null;
  promoNote?: string | null;
  availabilityStatus: 'UNKNOWN' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  quantityHint?: number | null;
  nutrition: {
    kcal: number;
    proteinG: number;
    fatG: number;
    carbsG: number;
    confidence: 'EXACT' | 'ESTIMATED';
    sourceName: string;
  } | null;
  allergens: string[];
  /** Ingredient, который этот товар закрывает в корзине (code ингредиента). */
  ingredientCode?: string | null;
  matchScore?: number;
  linkNote?: string | null;
}

// ───────────────────────────────Единицы измерения───────────────────

export const units: UnitSeed[] = [
  { code: 'g', nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1, mlEquivalent: null },
  { code: 'kg', nameRu: 'килограмм', kind: 'MASS', gramsEquivalent: 1000, mlEquivalent: null },
  { code: 'ml', nameRu: 'миллилитр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1 },
  { code: 'l', nameRu: 'литр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1000 },
  { code: 'pcs', nameRu: 'штука', kind: 'PIECE', gramsEquivalent: null, mlEquivalent: null },
  { code: 'piece', nameRu: 'ломтик / порционный кусок', kind: 'PIECE', gramsEquivalent: null, mlEquivalent: null },
  { code: 'tbsp', nameRu: 'столовая ложка', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 15 },
  { code: 'tsp', nameRu: 'чайная ложка', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 5 },
  { code: 'pinch', nameRu: 'щепотка', kind: 'OTHER', gramsEquivalent: null, mlEquivalent: null },
  { code: 'bunch', nameRu: 'пучок', kind: 'OTHER', gramsEquivalent: null, mlEquivalent: null },
  { code: 'clove', nameRu: 'зубчик', kind: 'PIECE', gramsEquivalent: 5, mlEquivalent: null },
  { code: 'sprig', nameRu: 'веточка', kind: 'OTHER', gramsEquivalent: null, mlEquivalent: null },
];

// ───────────────────────────────Аллергены (14 eu_allergens)─────────

export const allergens: AllergenSeed[] = [
  { code: 'gluten_wheat', nameRu: 'Глютен (пшеница, рожь, ячмень, овёс)' },
  { code: 'milk_lactose', nameRu: 'Молоко и лактоза' },
  { code: 'egg', nameRu: 'Яйцо' },
  { code: 'fish', nameRu: 'Рыба' },
  { code: 'shellfish', nameRu: 'Ракообразные и моллюски' },
  { code: 'peanut', nameRu: 'Арахис' },
  { code: 'tree_nuts', nameRu: 'Орехи (кроме арахиса)' },
  { code: 'soy', nameRu: 'Соя' },
  { code: 'celery', nameRu: 'Сельдерей' },
  { code: 'mustard', nameRu: 'Горчица' },
  { code: 'sesame', nameRu: 'Кунжут' },
  { code: 'sulphites', nameRu: 'Сульфиты (E220–E228)' },
  { code: 'lupin', nameRu: 'Люпин' },
  { code: 'molluscs', nameRu: 'Моллюски' },
];

// ───────────────────────────Диетические ограничения─────────────────

export const restrictions: RestrictionSeed[] = [
  { code: 'vegetarian', nameRu: 'Вегетарианство', kind: 'VEGETARIAN', isHard: true, description: 'Исключает мясо и рыбу; допускает молочные продукты и яйца.' },
  { code: 'vegan', nameRu: 'Веганство', kind: 'VEGAN', isHard: true, description: 'Исключает все продукты животного происхождения.' },
  { code: 'lactose_free', nameRu: 'Без лактозы', kind: 'INTOLERANCE', isHard: true, description: 'Исключает молоко и молочные продукты; масло сливочное допускается в следовом количестве (лактоза < 0.1 г на порцию).' },
  { code: 'gluten_free', nameRu: 'Без глютена', kind: 'INTOLERANCE', isHard: true, description: 'Исключает пшеницу, рожь, ячмень и овёс с неустановленным происхождением.' },
  { code: 'no_pork', nameRu: 'Без свинины', kind: 'RELIGIOUS', isHard: true, description: 'Исключает свинину и свиной жир, включая желатин животного происхождения.' },
  { code: 'no_beef', nameRu: 'Без говядины', kind: 'RELIGIOUS', isHard: true, description: 'Исключает говядину и говяжий жир/бульон.' },
  { code: 'nut_free', nameRu: 'Без орехов', kind: 'ALLERGY', isHard: true, description: 'Исключает арахис и древесные орехи, включая ореховые масла.' },
  { code: 'no_alcohol', nameRu: 'Без алкоголя', kind: 'PERSONAL_EXCLUSION', isHard: true, description: 'Исключает алкоголь как ингредиент; уксус допускается (следы испаряются при термообработке).' },
  { code: 'low_salt', nameRu: 'Мало соли', kind: 'MEDICAL', isHard: false, description: 'Ограничение добавляемой соли и солёных соусов; учитывается как мягкий штраф в расчёте.' },
  { code: 'low_sugar', nameRu: 'Мало сахара', kind: 'MEDICAL', isHard: false, description: 'Ограничение добавленного сахара; учитывается как мягкий штраф в расчёте.' },
];

// ───────────────────────────Ингредиенты (90 позиций)───────────────
// КБЖУ на 100 г / 100 мл. EXACT — только там, где значение совпадает с
// указанием конкретной упаковки из каталога; справочные и обобщённые значения
// честно помечены ESTIMATED.

export const ingredients: IngredientSeed[] = [
  // ── Зерновые, крупы, макаронные ──
  {
    code: 'oat_flakes', nameRu: 'Овсяные хлопья', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 379, proteinG: 13.1, fatG: 6.2, carbsG: 61.4, fiberG: 10.6, sugarG: 0.9, saturatedFatG: 1.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['gluten_wheat'],
  },
  {
    code: 'buckwheat', nameRu: 'Гречка', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 343, proteinG: 12.6, fatG: 3.3, carbsG: 68.0, fiberG: 10.0, sugarG: 1.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'bulgur', nameRu: 'Булгур', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 342, proteinG: 12.0, fatG: 1.5, carbsG: 63.0, fiberG: 9.5, confidence: 'ESTIMATED', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: ['gluten_wheat'],
  },
  {
    code: 'rice_white', nameRu: 'Рис белый', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 358, proteinG: 7.0, fatG: 1.0, carbsG: 77.0, fiberG: 2.4, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'rice_brown', nameRu: 'Рис бурый', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 350, proteinG: 7.5, fatG: 2.5, carbsG: 73.0, fiberG: 3.5, confidence: 'ESTIMATED', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: [],
  },
  {
    code: 'quinoa', nameRu: 'Киноа', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 368, proteinG: 14.1, fatG: 6.1, carbsG: 64.0, fiberG: 7.0, confidence: 'ESTIMATED', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: [],
  },
  {
    code: 'pasta_durum', nameRu: 'Макароны из твёрдых сортов пшеницы', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 349, proteinG: 10.4, fatG: 1.0, carbsG: 71.0, fiberG: 3.2, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые) / локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['gluten_wheat'],
  },
  {
    code: 'spaghetti_durum', nameRu: 'Спагетти из твёрдых сортов пшеницы', category: 'grains', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 349, proteinG: 10.4, fatG: 1.0, carbsG: 71.0, fiberG: 3.2, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые) / локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['gluten_wheat'],
  },
  {
    code: 'lentils_red', nameRu: 'Чечевица красная', category: 'legumes', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 345, proteinG: 24.0, fatG: 1.1, carbsG: 60.0, fiberG: 7.9, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'lentils_green', nameRu: 'Чечевица зелёная', category: 'legumes', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 345, proteinG: 24.0, fatG: 1.1, carbsG: 60.0, fiberG: 7.9, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'chickpeas_dry', nameRu: 'Нут сушёный', category: 'legumes', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 364, proteinG: 19.3, fatG: 6.0, carbsG: 55.0, fiberG: 12.2, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'beans_red_dry', nameRu: 'Фасоль красная сушёная', category: 'legumes', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 292, proteinG: 21.5, fatG: 2.0, carbsG: 47.0, fiberG: 15.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'bread_rye', nameRu: 'Хлеб ржаной', category: 'bakery', storageClass: 'OTHER',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 256, proteinG: 6.5, fatG: 1.9, carbsG: 48.0, fiberG: 6.0, sugarG: 1.5, saltG: 1.2, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['gluten_wheat'], traceAllergens: ['sesame'],
  },
  {
    code: 'bread_wholegrain', nameRu: 'Хлеб цельнозерновой', category: 'bakery', storageClass: 'OTHER',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 247, proteinG: 8.0, fatG: 2.5, carbsG: 45.0, fiberG: 6.5, sugarG: 2.0, saltG: 1.1, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['gluten_wheat'], traceAllergens: ['sesame'],
  },
  {
    code: 'tortilla_wholewheat', nameRu: 'Тортилья цельнозерновая', category: 'bakery', storageClass: 'OTHER',
    defaultUnitCode: 'piece', unitMassGrams: 35, isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 307, proteinG: 9.1, fatG: 5.2, carbsG: 50.0, fiberG: 6.0, saltG: 1.0, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['gluten_wheat'],
  },

  // ── Овощи, зелень, грибы ──
  {
    code: 'cucumber', nameRu: 'Огурец', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 15, proteinG: 0.8, fatG: 0.1, carbsG: 2.8, fiberG: 1.0, sugarG: 2.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'tomato', nameRu: 'Помидор', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 20, proteinG: 0.9, fatG: 0.2, carbsG: 3.7, fiberG: 1.2, sugarG: 2.6, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'cabbage', nameRu: 'Капуста белокочанная', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 27, proteinG: 1.8, fatG: 0.1, carbsG: 5.4, fiberG: 2.5, sugarG: 3.9, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'carrot', nameRu: 'Морковь', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 35, proteinG: 1.3, fatG: 0.1, carbsG: 6.9, fiberG: 2.4, sugarG: 4.7, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'onion', nameRu: 'Лук репчатый', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 40, proteinG: 1.4, fatG: 0.0, carbsG: 8.2, fiberG: 1.7, sugarG: 4.2, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'potato', nameRu: 'Картофель', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 82, proteinG: 2.0, fatG: 0.4, carbsG: 16.7, fiberG: 1.4, sugarG: 1.3, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'beetroot', nameRu: 'Свёкла', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 43, proteinG: 1.5, fatG: 0.1, carbsG: 8.8, fiberG: 2.1, sugarG: 6.8, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'zucchini', nameRu: 'Кабачок', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 24, proteinG: 1.2, fatG: 0.3, carbsG: 4.6, fiberG: 1.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'eggplant', nameRu: 'Баклажан', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 25, proteinG: 1.2, fatG: 0.2, carbsG: 4.5, fiberG: 2.5, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'bell_pepper', nameRu: 'Перец сладкий', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 27, proteinG: 1.3, fatG: 0.3, carbsG: 5.3, fiberG: 2.1, sugarG: 4.2, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'broccoli', nameRu: 'Брокколи', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 34, proteinG: 2.8, fatG: 0.4, carbsG: 6.6, fiberG: 2.6, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'cauliflower', nameRu: 'Цветная капуста', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 30, proteinG: 2.4, fatG: 0.3, carbsG: 5.0, fiberG: 2.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'spinach', nameRu: 'Шпинат', category: 'greens', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 23, proteinG: 2.9, fatG: 0.4, carbsG: 2.0, fiberG: 2.2, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'leaf_lettuce', nameRu: 'Салат листовой', category: 'greens', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 15, proteinG: 1.4, fatG: 0.2, carbsG: 2.0, fiberG: 1.3, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'dill', nameRu: 'Укроп', category: 'greens', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 40, proteinG: 2.5, fatG: 0.6, carbsG: 7.0, fiberG: 2.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'parsley', nameRu: 'Петрушка', category: 'greens', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 49, proteinG: 3.7, fatG: 0.8, carbsG: 8.8, fiberG: 3.3, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'green_onion', nameRu: 'Лук зелёный', category: 'greens', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 32, proteinG: 1.8, fatG: 0.3, carbsG: 6.0, fiberG: 2.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'garlic', nameRu: 'Чеснок', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'clove', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 149, proteinG: 6.5, fatG: 0.5, carbsG: 31.2, fiberG: 2.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'celery_stalk', nameRu: 'Сельдерей стеблевой', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 16, proteinG: 0.7, fatG: 0.2, carbsG: 3.0, fiberG: 1.6, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['celery'],
  },
  {
    code: 'mushrooms_champignon', nameRu: 'Шампиньоны свежие', category: 'vegetables', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 22, proteinG: 3.1, fatG: 0.3, carbsG: 3.3, fiberG: 1.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'peas_green', nameRu: 'Горошек зелёный', category: 'vegetables', storageClass: 'FROZEN',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 79, proteinG: 5.4, fatG: 0.4, carbsG: 13.6, fiberG: 5.1, sugarG: 4.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'sauerkraut', nameRu: 'Капуста квашеная', category: 'vegetables', storageClass: 'CANNED',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 19, proteinG: 1.8, fatG: 0.1, carbsG: 4.5, fiberG: 2.0, saltG: 1.7, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'pickled_cucumber', nameRu: 'Огурец маринованный', category: 'vegetables', storageClass: 'CANNED',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 16, proteinG: 0.8, fatG: 0.2, carbsG: 2.6, saltG: 1.2, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: [],
  },

  // ── Фрукты, ягоды, орехи, сухофрукты ──
  {
    code: 'apple', nameRu: 'Яблоко', category: 'fruits', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 52, proteinG: 0.4, fatG: 0.4, carbsG: 13.8, fiberG: 2.4, sugarG: 10.4, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'banana', nameRu: 'Банан', category: 'fruits', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 96, proteinG: 1.5, fatG: 0.1, carbsG: 21.8, fiberG: 1.7, sugarG: 19.7, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'pear', nameRu: 'Груша', category: 'fruits', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 57, proteinG: 0.4, fatG: 0.1, carbsG: 14.9, fiberG: 2.8, sugarG: 9.8, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'plum', nameRu: 'Слива', category: 'fruits', storageClass: 'FRESH_PRODUCE',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 46, proteinG: 0.8, fatG: 0.3, carbsG: 9.6, fiberG: 1.5, sugarG: 9.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'raisins', nameRu: 'Изюм', category: 'dried_fruits', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 264, proteinG: 2.9, fatG: 0.6, carbsG: 66.0, fiberG: 3.7, sugarG: 59.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [], traceAllergens: ['sulphites'],
  },
  {
    code: 'walnuts', nameRu: 'Грецкий орех', category: 'nuts', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 654, proteinG: 15.2, fatG: 65.2, carbsG: 7.0, fiberG: 6.7, sugarG: 2.6, saturatedFatG: 6.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['tree_nuts'],
  },
  {
    code: 'sunflower_seeds', nameRu: 'Семена подсолнечника', category: 'nuts', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 578, proteinG: 20.7, fatG: 49.9, carbsG: 16.0, fiberG: 8.6, saturatedFatG: 4.5, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'pumpkin_seeds', nameRu: 'Семена тыквы', category: 'nuts', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 559, proteinG: 30.2, fatG: 49.1, carbsG: 12.0, fiberG: 6.0, confidence: 'ESTIMATED', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: [],
  },

  // ── Молочные продукты и яйца ──
  {
    code: 'milk_25', nameRu: 'Молоко 2.5%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'ml', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 52, proteinG: 2.8, fatG: 2.5, carbsG: 4.7, sugarG: 4.7, saturatedFatG: 1.6, saltG: 0.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'kefir_1', nameRu: 'Кефир 1%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'ml', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 40, proteinG: 2.9, fatG: 1.0, carbsG: 4.0, sugarG: 4.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'yogurt_natural_2', nameRu: 'Йогурт натуральный 2% без добавок', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 60, proteinG: 4.3, fatG: 2.0, carbsG: 5.0, sugarG: 5.0, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'cottage_5', nameRu: 'Творог 5%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 121, proteinG: 17.2, fatG: 5.0, carbsG: 1.8, saturatedFatG: 3.2, saltG: 0.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'cottage_9', nameRu: 'Творог 9%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 163, proteinG: 16.5, fatG: 9.0, carbsG: 1.8, saturatedFatG: 5.8, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'cottage_fatty', nameRu: 'Творог 18%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 232, proteinG: 16.5, fatG: 18.0, carbsG: 1.8, saturatedFatG: 11.5, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'cheese_semihard', nameRu: 'Сыр полутвёрдый (типа «Российский»)', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 363, proteinG: 23.0, fatG: 29.5, carbsG: 0.3, saturatedFatG: 18.4, saltG: 1.9, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'mozzarella', nameRu: 'Моцарелла', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 280, proteinG: 22.0, fatG: 22.0, carbsG: 1.5, saturatedFatG: 13.1, saltG: 1.1, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'sour_cream_15', nameRu: 'Сметана 15%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 160, proteinG: 2.6, fatG: 15.0, carbsG: 3.0, sugarG: 3.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'butter', nameRu: 'Масло сливочное 82.5%', category: 'dairy', storageClass: 'DAIRY',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 748, proteinG: 0.5, fatG: 82.5, carbsG: 0.8, saturatedFatG: 53.0, saltG: 0.05, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['milk_lactose'],
  },
  {
    code: 'egg_chicken', nameRu: 'Яйцо куриное', category: 'eggs', storageClass: 'DAIRY',
    defaultUnitCode: 'pcs', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    // Справочный вес одного яйца категории С1: упаковка «10 яиц С1» весит ≈ 650 г.
    // Значение приближённое — спрос в штурах переводится в граммы с пометкой APPROXIMATE_UNIT.
    unitMassGrams: 65,
    nutrition: { kcal: 157, proteinG: 12.7, fatG: 11.5, carbsG: 0.7, saturatedFatG: 3.1, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['egg'],
  },

  // ── Мясо и птица ──
  {
    code: 'chicken_fillet', nameRu: 'Филе куриной грудки', category: 'meat_poultry', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 110, proteinG: 23.6, fatG: 1.9, carbsG: 0.0, saturatedFatG: 0.6, saltG: 0.06, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'chicken_thigh', nameRu: 'Филе куриного бедра', category: 'meat_poultry', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 185, proteinG: 20.4, fatG: 11.3, carbsG: 0.0, saturatedFatG: 3.6, confidence: 'ESTIMATED', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: [],
  },
  {
    code: 'chicken_liver', nameRu: 'Печень куриная', category: 'meat_poultry', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 139, proteinG: 20.4, fatG: 5.7, carbsG: 1.4, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'turkey_fillet', nameRu: 'Филе индейки', category: 'meat_poultry', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 130, proteinG: 21.6, fatG: 4.2, carbsG: 0.0, saturatedFatG: 1.2, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: [],
  },
  {
    code: 'beef_lean', nameRu: 'Говядина зачистная (нежирная)', category: 'meat', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 187, proteinG: 18.9, fatG: 12.4, carbsG: 0.0, saturatedFatG: 5.6, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'pork_tenderloin', nameRu: 'Корейка свиная (без жира)', category: 'meat', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 190, proteinG: 21.0, fatG: 11.0, carbsG: 0.0, saturatedFatG: 4.1, confidence: 'ESTIMATED', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: [],
  },

  // ── Рыба и морепродукты ──
  {
    code: 'pollock', nameRu: 'Минтай', category: 'fish', storageClass: 'FROZEN',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 79, proteinG: 17.8, fatG: 1.6, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['fish'],
  },
  {
    code: 'cod', nameRu: 'Треска', category: 'fish', storageClass: 'FROZEN',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 78, proteinG: 17.5, fatG: 0.7, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['fish'],
  },
  {
    code: 'salmon', nameRu: 'Сёмга (филе)', category: 'fish', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 202, proteinG: 21.6, fatG: 12.8, carbsG: 0.0, saturatedFatG: 2.5, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['fish'],
  },
  {
    code: 'tuna_canned', nameRu: 'Тунец консервированный (в собственном соку)', category: 'fish', storageClass: 'CANNED',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 104, proteinG: 23.9, fatG: 0.8, carbsG: 0.0, saltG: 1.0, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['fish'],
  },
  {
    code: 'shrimp', nameRu: 'Креветки очищенные', category: 'seafood', storageClass: 'FROZEN',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 90, proteinG: 20.6, fatG: 1.0, carbsG: 0.4, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['shellfish'],
  },
  {
    code: 'herring', nameRu: 'Сельдь слабосолёная', category: 'fish', storageClass: 'MEAT_FISH',
    defaultUnitCode: 'g', isCompleteProtein: true, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 185, proteinG: 19.6, fatG: 11.7, carbsG: 0.0, saltG: 2.3, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: ['fish'], traceAllergens: ['sulphites'],
  },

  // ── Жиры, масла, соусы ──
  {
    code: 'oil_sunflower', nameRu: 'Масло подсолнечное рафинированное', category: 'oils', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 899, proteinG: 0.0, fatG: 99.9, carbsG: 0.0, saturatedFatG: 11.7, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'oil_olive', nameRu: 'Масло оливковое', category: 'oils', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 884, proteinG: 0.0, fatG: 100.0, carbsG: 0.0, saturatedFatG: 13.8, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: [],
  },
  {
    code: 'mayonnaise_provencal', nameRu: 'Майонез «Провансаль» (63%)', category: 'condiments', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 627, proteinG: 0.8, fatG: 63.0, carbsG: 5.0, sugarG: 3.0, saturatedFatG: 9.5, saltG: 1.4, confidence: 'ESTIMATED', sourceName: 'Расчёт по составу рецептуры (этикетка типового производителя)' },
    allergens: ['egg', 'mustard'],
  },
  {
    code: 'tomato_paste', nameRu: 'Томатная паста', category: 'condiments', storageClass: 'CANNED',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 112, proteinG: 4.8, fatG: 0.9, carbsG: 21.6, fiberG: 3.0, sugarG: 12.0, saltG: 1.3, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'ketchup_light', nameRu: 'Кетчуп (без добавленного сахара)', category: 'condiments', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 91, proteinG: 1.0, fatG: 0.2, carbsG: 20.0, sugarG: 18.0, saltG: 2.2, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['celery'], traceAllergens: ['mustard'],
  },
  {
    code: 'soy_sauce', nameRu: 'Соус соевый', category: 'condiments', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 53, proteinG: 4.8, fatG: 0.1, carbsG: 6.0, sugarG: 1.0, saltG: 14.5, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['soy', 'gluten_wheat'], traceAllergens: ['sulphites'],
  },
  {
    code: 'mustard_table', nameRu: 'Горчица столовая', category: 'condiments', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 164, proteinG: 7.9, fatG: 9.5, carbsG: 9.0, saltG: 3.0, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['mustard'],
  },
  {
    code: 'vinegar_table_9', nameRu: 'Уксус столовый 9%', category: 'condiments', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 20, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },

  // ── Прочее ──
  {
    code: 'honey', nameRu: 'Мёд', category: 'sweeteners', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 329, proteinG: 0.8, fatG: 0.0, carbsG: 81.5, sugarG: 81.5, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'sugar_white', nameRu: 'Сахар-песок', category: 'sweeteners', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 387, proteinG: 0.0, fatG: 0.0, carbsG: 99.8, sugarG: 99.8, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'salt_table', nameRu: 'Соль пищевая', category: 'spices', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 0, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, saltG: 100.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'black_pepper', nameRu: 'Перец чёрный молотый', category: 'spices', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 251, proteinG: 10.4, fatG: 3.3, carbsG: 64.0, fiberG: 25.3, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'dried_herb_mix', nameRu: 'Смесь сухих трав (базилик, орегано)', category: 'spices', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 260, proteinG: 9.0, fatG: 4.0, carbsG: 60.0, fiberG: 20.0, confidence: 'ESTIMATED', sourceName: 'Расчёт по составу смеси' },
    allergens: [],
  },
  {
    code: 'baking_powder', nameRu: 'Разрыхлитель теста', category: 'baking', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 0, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: [],
  },
  {
    code: 'cocoa_powder', nameRu: 'Какао-порошок', category: 'baking', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 374, proteinG: 24.3, fatG: 15.0, carbsG: 26.0, fiberG: 33.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [], traceAllergens: ['milk_lactose'],
  },
  {
    code: 'gelatin', nameRu: 'Желатин пищевой', category: 'baking', storageClass: 'DRY_GOODS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 354, proteinG: 87.0, fatG: 0.0, carbsG: 0.6, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: [],
  },
  // ── Жидкости для расчёта массы блюд (вода и бульон варятся по шагам рецептов) ──
  {
    code: 'water', nameRu: 'Вода питьевая', category: 'other', storageClass: 'OTHER',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 0, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, fiberG: 0.0, confidence: 'EXACT', sourceName: 'Таблицы пищевой ценности (расчёт по составу)' },
    allergens: [],
  },
  {
    code: 'broth_beef', nameRu: 'Бульон говяжий (варится из воды и мяса)', category: 'other', storageClass: 'OTHER',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 6, proteinG: 0.9, fatG: 0.2, carbsG: 0.2, fiberG: 0.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'broth_chicken', nameRu: 'Бульон куриный (варится из воды и мяса)', category: 'other', storageClass: 'OTHER',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 6, proteinG: 1.0, fatG: 0.2, carbsG: 0.2, fiberG: 0.0, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'broth_vegetable', nameRu: 'Бульон овощной (варится из воды и овощей)', category: 'other', storageClass: 'OTHER',
    defaultUnitCode: 'ml', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 5, proteinG: 0.4, fatG: 0.1, carbsG: 0.6, fiberG: 0.2, confidence: 'ESTIMATED', sourceName: 'Локальный справочник NutriWeek (не верифицирован)' },
    allergens: [],
  },
  {
    code: 'peanut_butter', nameRu: 'Арахисовая паста', category: 'nuts', storageClass: 'CONDIMENTS',
    defaultUnitCode: 'g', isCompleteProtein: false, nutritionKnown: true, compositionKnown: true,
    nutrition: { kcal: 588, proteinG: 25.0, fatG: 50.0, carbsG: 16.0, fiberG: 6.0, sugarG: 9.0, saturatedFatG: 10.3, saltG: 0.6, confidence: 'ESTIMATED', sourceName: 'Этикетки типовых производителей (обобщённые)' },
    allergens: ['peanut'], traceAllergens: ['tree_nuts'],
  },
];

// ───────────────────────────────Теги рецептов───────────────────────

export const tags: TagSeed[] = [
  { code: 'high_protein', nameRu: 'Высокий белок' },
  { code: 'quick', nameRu: 'Быстро (до 30 минут)' },
  { code: 'batch_cooking', nameRu: 'Готовится впрок' },
  { code: 'meal_prep', nameRu: 'Подходит для контейнеров' },
  { code: 'budget', nameRu: 'Бюджетно' },
  { code: 'vegetarian', nameRu: 'Вегетарианское' },
  { code: 'vegan', nameRu: 'Веганское' },
  { code: 'gluten_free', nameRu: 'Без глютена' },
  { code: 'lactose_free', nameRu: 'Без лактозы' },
  { code: 'nut_free', nameRu: 'Без орехов' },
  { code: 'low_calorie', nameRu: 'Низкокалорийное' },
  { code: 'kids', nameRu: 'Детское' },
  { code: 'one_pot', nameRu: 'Одна посуда' },
  { code: 'freezer_ok', nameRu: 'Можно замораживать' },
];

// ───────────────────────────────Оборудование────────────────────────

export const equipment: EquipmentSeed[] = [
  { code: 'skillet', nameRu: 'Сковорода' },
  { code: 'saucepan', nameRu: 'Кастрюля' },
  { code: 'pot_3l', nameRu: 'Кастрюля 3 л' },
  { code: 'baking_dish', nameRu: 'Форма для запекания' },
  { code: 'oven', nameRu: 'Духовка' },
    { code: 'knife', nameRu: 'Нож' },
  { code: 'cutting_board', nameRu: 'Разделочная доска' },
  { code: 'mixing_bowl', nameRu: 'Миска для смешивания' },
  { code: 'colander', nameRu: 'Дуршлаг' },
  { code: 'blender', nameRu: 'Блендер' },
  { code: 'grater', nameRu: 'Тёрка' },
  { code: 'peeler', nameRu: 'Овощечистка' },
  { code: 'measuring_cup', nameRu: 'Мерный стакан' },
];

// ───────────────────────────────Рецепты (33)────────────────────────
// Все количества ингредиентов — НА ВЕСЬ РЕЦЕПТ (на servingsDefault порций), в g/ml/pcs.
// Домен масштабирует их пропорционально числу порций: scaleQuantity(quantity, servingsDefault, servings)
// (packages/domain/src/units/conversion.ts). Поэтому значения ниже — закладка на всю кастрюлю/форму,
// а не на одну порцию; калорийность на порцию = (сумма по ингредиентам) / servingsDefault.

for (const {code, ndb, ...macros} of usda) {
  const ingredient = ingredients.find(i => i.code === code);
  if (!ingredient) throw Error(`Нет ингредиента для записи USDA ${ndb}: ${code}`);
  ingredient.nutrition = { ...macros, confidence:'ESTIMATED', sourceName:`USDA SR28 · NDB ${ndb} (на 100 г)` };
}
export const recipes: RecipeSeed[] = [
  ...adaptations,
  // ── Завтраки ──
  {
    slug: 'oatmeal-milk-banana', titleRu: 'Овсяная каша на молоке с бананом',
    descriptionRu: 'Классичесная завтрашняя каша: овсяные хлопья на молоке с бананом. Медленные углеводы и сытость до обеда.',
    category: 'BREAKFAST', cuisine: 'русская', servingsDefault: 2, cookMinutes: 15, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'oat_flakes', unitCode: 'g', quantity: 120, isMain: true, substituteGroup: 'grain' },
      // 350 мл молока на порцию — густая, но нормальная каша.
      { ingredientCode: 'milk_25', unitCode: 'ml', quantity: 700, substituteGroup: 'milk' },
      { ingredientCode: 'banana', unitCode: 'g', quantity: 140 },
      { ingredientCode: 'sugar_white', unitCode: 'g', quantity: 12, isOptional: true },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
    ],
    steps: [
      { textRu: 'Довести молоко до кипения, всыпать хлопья и соль.', minutes: 5 },
      { textRu: 'Варить на слабом огне 10 минут, помешивая.', minutes: 10 },
      { textRu: 'Добавить нарезанный банан и сахар, перемешать.', minutes: 2 },
    ],
    tags: ['quick', 'vegetarian', 'kids', 'budget'], equipment: ['saucepan', 'measuring_cup'],
  },
  {
    slug: 'cottage-cheese-bake-with-apple', titleRu: 'Сырники с яблоком',
    descriptionRu: 'Творожные сырники с яблоком и минимальным количеством сахара. Белковый завтрак на сковороде.',
    category: 'BREAKFAST', cuisine: 'русская', servingsDefault: 2, cookMinutes: 20, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'cottage_5', unitCode: 'g', quantity: 300, isMain: true, substituteGroup: 'protein' },
      // 1 яйцо на 2 порции (по шагам рецепта творог размять с яйцом).
      { ingredientCode: 'egg_chicken', unitCode: 'pcs', quantity: 1, substituteGroup: 'binder' },
      { ingredientCode: 'oat_flakes', unitCode: 'g', quantity: 50, note: 'измельчить в крошку' },
      { ingredientCode: 'apple', unitCode: 'g', quantity: 170 },
      { ingredientCode: 'sugar_white', unitCode: 'g', quantity: 25, isOptional: true },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 25 },
    ],
    steps: [
      { textRu: 'Творог размять с яйцом и сахаром.', minutes: 5 },
      { textRu: 'Вмешать овсяную крошку и натёртое яблоко, дать постоять 10 минут.', minutes: 10 },
      { textRu: 'Сформировать сырники и обжарить на масле по 3–4 минуты с каждой стороны.', minutes: 8 },
    ],
    tags: ['high_protein', 'vegetarian'], equipment: ['skillet', 'grater', 'mixing_bowl'],
  },
  {
    slug: 'omelette-with-tomato-and-cheese', titleRu: 'Омлет с помидором и сыром',
    descriptionRu: 'Белковый омлет из двух яиц на порцию с помидором и сыром. Готовится за 10 минут.',
    category: 'BREAKFAST', cuisine: 'европейская', servingsDefault: 2, cookMinutes: 10, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      // 2 яйца на порцию (4 яйца на 2 порции) — по описанию рецепта.
      { ingredientCode: 'egg_chicken', unitCode: 'pcs', quantity: 4, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'milk_25', unitCode: 'ml', quantity: 150 },
      { ingredientCode: 'tomato', unitCode: 'g', quantity: 180 },
      { ingredientCode: 'cheese_semihard', unitCode: 'g', quantity: 90 },
      { ingredientCode: 'butter', unitCode: 'g', quantity: 20 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.5 },
    ],
    steps: [
      { textRu: 'Яйца взбить с молоком и солью.', minutes: 3 },
      { textRu: 'Вылить на разогретую смазанную маслом сковороду, готовить под крышкой 6 минут.', minutes: 6 },
      { textRu: 'За 2 минуты до готовности выложить нарезанный помидор и посыпать тёртым сыром.', minutes: 3 },
    ],
    tags: ['high_protein', 'quick', 'vegetarian'], equipment: ['skillet', 'grater'],
  },
  {
    slug: 'cottage-casserole-light', titleRu: 'Лёгкая творожная запеканка',
    descriptionRu: 'Запеканка из творога с морковью и минимумом сахара. Подходит для завтрака и перекуса, готовится впрок на 2 дня.',
    category: 'BREAKFAST', cuisine: 'русская', servingsDefault: 2, cookMinutes: 45, prepMinutes: 20,
    difficulty: 'MEDIUM', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'cottage_5', unitCode: 'g', quantity: 400, isMain: true, substituteGroup: 'protein' },
      // 1 яйцо на форму (по шагам рецепта творог смешать с яйцом).
      { ingredientCode: 'egg_chicken', unitCode: 'pcs', quantity: 1, substituteGroup: 'binder' },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'oat_flakes', unitCode: 'g', quantity: 60, note: '~4 ст. л. на всю форму' },
      { ingredientCode: 'milk_25', unitCode: 'ml', quantity: 80, note: 'для мягкости запеканки' },
      { ingredientCode: 'sugar_white', unitCode: 'g', quantity: 25, isOptional: true },
      { ingredientCode: 'baking_powder', unitCode: 'g', quantity: 3 },
    ],
    steps: [
      { textRu: 'Творог смешать с яйцами, сахаром и разрыхлителем.', minutes: 8 },
      { textRu: 'Добавить натёртую морковь и овсяные хлопья, перемешать.', minutes: 7 },
      { textRu: 'Выложить в форму и запекать при 180 °C 45 минут.', minutes: 45 },
    ],
    tags: ['high_protein', 'batch_cooking', 'vegetarian', 'kids'], equipment: ['baking_dish', 'oven', 'grater'],
  },
  {
    slug: 'egg-salad-sandwich-breakfast', titleRu: 'Бутерброд с яйцом и овощами',
    descriptionRu: 'Сытный завтрак на ржаном хлебе: яйцо, огурец, листовой салат. Собирается за 10 минут.',
    category: 'BREAKFAST', cuisine: 'русская', servingsDefault: 2, cookMinutes: 8, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'bread_rye', unitCode: 'g', quantity: 140, isMain: true },
      { ingredientCode: 'egg_chicken', unitCode: 'pcs', quantity: 3, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'cucumber', unitCode: 'g', quantity: 110 },
      { ingredientCode: 'leaf_lettuce', unitCode: 'g', quantity: 40 },
      { ingredientCode: 'cheese_semihard', unitCode: 'g', quantity: 50, isOptional: true },
      { ingredientCode: 'mayonnaise_provencal', unitCode: 'g', quantity: 25, isOptional: true },
    ],
    steps: [
      { textRu: 'Яйца сварить вкрутую (8 минут), остудить и нарезать.', minutes: 8 },
      { textRu: 'Хлеб намазать майонезом, выложить салат, яйцо и огурец.', minutes: 4 },
    ],
    tags: ['quick', 'vegetarian'], equipment: ['saucepan', 'knife', 'cutting_board'],
  },

  // ── Супы ──
  {
    slug: 'chicken-noodle-soup', titleRu: 'Куриный суп с лапшой',
    descriptionRu: 'Домашний куриный суп с макаронами и овощной зажаркой. Варится впрок на 2 дня.',
    category: 'SOUP', cuisine: 'русская', servingsDefault: 4, cookMinutes: 50, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'chicken_fillet', unitCode: 'g', quantity: 300, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'pasta_durum', unitCode: 'g', quantity: 110 },
      { ingredientCode: 'potato', unitCode: 'g', quantity: 200 },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 60 },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 15 },
      { ingredientCode: 'dill', unitCode: 'g', quantity: 4 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.5 },
      // Вода по шагам рецепта (2.5 л на закладку); часть выкипает при варке —
      // в готовый суп уходит ~1.6 л, т. е. ~400 мл на порцию.
      { ingredientCode: 'broth_chicken', unitCode: 'ml', quantity: 1600 },
    ],
    steps: [
      { textRu: 'Филе залить 2.5 л холодной воды, варить после закипания 20 минут.', minutes: 20 },
      { textRu: 'Достать филе, нарезать; в бульон положить нарезанный картофель.', minutes: 8 },
      { textRu: 'На сковороде пассеровать лук и морковь на масле 7 минут.', minutes: 7 },
      { textRu: 'Всыпать лапшу, варить 8 минут, вернуть мясо и зажарку.', minutes: 10 },
      { textRu: 'Добавить укроп и соль, дать постоять 5 минут.', minutes: 5 },
    ],
    tags: ['batch_cooking', 'budget', 'kids'], equipment: ['pot_3l', 'skillet', 'knife'],
  },
  {
    slug: 'lentil-soup-veg', titleRu: 'Суп из красной чечевицы с овощами',
    descriptionRu: 'Густой суп-пюре из красной чечевицы. Растительный белок, готовится 30 минут без предварительного замачивания.',
    category: 'SOUP', cuisine: 'средиземноморская', servingsDefault: 4, cookMinutes: 30, prepMinutes: 10,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'lentils_red', unitCode: 'g', quantity: 230, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'potato', unitCode: 'g', quantity: 160 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 50 },
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 30 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 18 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.25, isOptional: true },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.5 },
      // Вода по шагам рецепта (1.8 л на закладку); часть выкипает при варке —
      // ~400 мл на порцию густого супа-пюре.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 1600 },
    ],
    steps: [
      { textRu: 'Чечевицу промыть, залить 1.8 л воды и варить 15 минут.', minutes: 15 },
      { textRu: 'Добавить нарезанные картофель, морковь и лук, варить ещё 12 минут.', minutes: 12 },
      { textRu: 'Пассеровать томатную пасту с маслом и чесноком 3 минуты, добавить в суп.', minutes: 4 },
      { textRu: 'Посолить; при желании часть супа пюрировать блендером.', minutes: 2 },
    ],
    tags: ['vegan', 'vegetarian', 'high_protein', 'gluten_free', 'one_pot', 'budget'], equipment: ['pot_3l', 'skillet', 'blender'],
  },
  {
    slug: 'borscht-lean', titleRu: 'Борщ постный с свёклой и капустой',
    descriptionRu: 'Постный борщ на свёкле и капусте с томатной пастой. Классический вариант без мяса, подходит для batch cooking.',
    category: 'SOUP', cuisine: 'русская', servingsDefault: 4, cookMinutes: 60, prepMinutes: 25,
    difficulty: 'MEDIUM', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'beetroot', unitCode: 'g', quantity: 250, isMain: true },
      { ingredientCode: 'cabbage', unitCode: 'g', quantity: 250, isMain: true },
      { ingredientCode: 'potato', unitCode: 'g', quantity: 350 },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 100 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 50 },
      // Постный борщ заправляется маслом по рецептуре — по столовой ложке
      // с горкой на порцию (~65 мл на закладку).
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 65 },
      { ingredientCode: 'vinegar_table_9', unitCode: 'ml', quantity: 3, note: 'для цвета свёклы' },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.5 },
      // Вода по шагам рецепта (2.2 л на закладку); часть выкипает при варке и
      // настаивании — ~450 мл борща на порцию.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 800 },
    ],
    steps: [
      { textRu: 'Свёклу и морковь натереть, лук нашинковать; пассеровать с томатной пастой и уксусом 12 минут.', minutes: 15 },
      { textRu: 'В 2.2 л кипящей воды варить нарезанный картофель 10 минут.', minutes: 10 },
      { textRu: 'Добавить шинкованную капусту, варить 7 минут.', minutes: 7 },
      { textRu: 'Ввести зажарку, варить ещё 8 минут и дать настояться 15 минут.', minutes: 23 },
    ],
    tags: ['vegan', 'vegetarian', 'batch_cooking', 'freezer_ok', 'budget', 'gluten_free'], equipment: ['pot_3l', 'skillet', 'grater'],
  },
  {
    slug: 'broccoli-cream-soup-veg', titleRu: 'Крем-суп из брокколи и цветной капусты',
    descriptionRu: 'Бархатистый крем-суп на картофеле без сливок. Готовится 30 минут, хорошо переносит разогрев.',
    category: 'SOUP', cuisine: 'европейская', servingsDefault: 4, cookMinutes: 30, prepMinutes: 10,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'broccoli', unitCode: 'g', quantity: 300, isMain: true },
      { ingredientCode: 'cauliflower', unitCode: 'g', quantity: 220, isMain: true },
      { ingredientCode: 'potato', unitCode: 'g', quantity: 350 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 60 },
      // Крем-суп заправляется маслом перед пюрированием — ~1.5 ст. л. на порцию.
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 70 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.25, isOptional: true },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.5 },
      // Вода по шагам рецепта (1.3 л на закладку); пюрируется вместе с супом —
      // ~400 мл крем-супа на порцию.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 800 },
    ],
    steps: [
      { textRu: 'Овощи разобрать на соцветия, картофель нарезать кубиком.', minutes: 8 },
      { textRu: 'В 1.3 л воды варить картофель и лук 10 минут, затем добавить капусту и брокколи.', minutes: 12 },
      { textRu: 'Варить 12 минут, пюрировать блендером с маслом и солью.', minutes: 8 },
    ],
    tags: ['vegan', 'vegetarian', 'low_calorie', 'gluten_free', 'one_pot'], equipment: ['pot_3l', 'blender'],
  },

  // ── Основные блюда ──
  {
    slug: 'baked-chicken-fillet-with-buckwheat', titleRu: 'Запечённое куриное филе с гречкой',
    descriptionRu: 'Белковая база недельного меню: куриное филе в духовке с гречкой и морковью. Подходит для контейнеров.',
    category: 'MAIN', cuisine: 'русская', servingsDefault: 2, cookMinutes: 40, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'chicken_fillet', unitCode: 'g', quantity: 260, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'buckwheat', unitCode: 'g', quantity: 220, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 60 },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 20 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.25, isOptional: true },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.5 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
      // Вода по шагам рецепта (150 мл на порцию) — уходит в кашу при запекании.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 300 },
    ],
    steps: [
      { textRu: 'Филе посолить, поперчить, натереть чесноком и оставить на 10 минут.', minutes: 10 },
      { textRu: 'Гречку промыть, смешать с нарезанными морковью и луком, добавить масло и 150 мл воды на порцию.', minutes: 8 },
      { textRu: 'Выложить крупу в форму, сверху — филе; запекать при 190 °C 30 минут.', minutes: 30 },
    ],
    tags: ['high_protein', 'batch_cooking', 'meal_prep', 'gluten_free'], equipment: ['baking_dish', 'oven', 'knife'],
  },
  {
    slug: 'turkey-fillet-with-quinoa', titleRu: 'Индейка с киноа и овощами',
    descriptionRu: 'Филе индейки, запечённое с киноа, перцем и луком. Разнообразие белка в недельном меню.',
    category: 'MAIN', cuisine: 'европейская', servingsDefault: 2, cookMinutes: 45, prepMinutes: 15,
    difficulty: 'MEDIUM', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'turkey_fillet', unitCode: 'g', quantity: 250, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'quinoa', unitCode: 'g', quantity: 200, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'bell_pepper', unitCode: 'g', quantity: 100 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 50 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 18 },
      { ingredientCode: 'dried_herb_mix', unitCode: 'g', quantity: 1 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
      // Вода для варки киноа (~2 объёма на 200 г крупы).
      { ingredientCode: 'water', unitCode: 'ml', quantity: 400 },
    ],
    steps: [
      { textRu: 'Киноа промыть и варить 15 минут в подсоленной воде.', minutes: 15 },
      { textRu: 'Индейку нарезать кусочками, смешать с нарезанными перцем и луком, маслом и травами.', minutes: 10 },
      { textRu: 'Запекать в форме при 190 °C 28 минут, смешать с киноа.', minutes: 28 },
    ],
    tags: ['high_protein', 'gluten_free', 'meal_prep'], equipment: ['saucepan', 'baking_dish', 'oven'],
  },
  {
    slug: 'pollock-baked-with-potatoes', titleRu: 'Минтай, запечённый с картофелем',
    descriptionRu: 'Рыбный ужин из доступного замороженного минтая с картофелем и луком. Дёшево и низкокалорийно.',
    category: 'MAIN', cuisine: 'русская', servingsDefault: 2, cookMinutes: 45, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'pollock', unitCode: 'g', quantity: 320, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'potato', unitCode: 'g', quantity: 450, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 65 },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 85 },
      // Минтай и картофель почти не дают жира — при запекании масло
      // нужно щедро (~25 мл на порцию), иначе калорийность не дотягивает.
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 50 },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.5 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
    ],
    steps: [
      { textRu: 'Картофель нарезать дольками, смешать с маслом, солью и перцем; запекать 20 минут при 200 °C.', minutes: 20 },
      { textRu: 'Рыбу посолить, выложить к картофелю вместе с кольцами лука и тёртой морковью.', minutes: 8 },
      { textRu: 'Запекать ещё 22 минуты при 190 °C.', minutes: 22 },
    ],
    tags: ['high_protein', 'low_calorie', 'budget', 'gluten_free'], equipment: ['baking_dish', 'oven', 'peeler'],
  },
  {
    slug: 'cod-under-vegetable-marinade', titleRu: 'Треска под овощным маринадом',
    descriptionRu: 'Треска, тушёная с морковью, луком и томатной пастой. Классический рыбный ужин к рису.',
    category: 'MAIN', cuisine: 'русская', servingsDefault: 2, cookMinutes: 35, prepMinutes: 15,
    difficulty: 'MEDIUM', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'cod', unitCode: 'g', quantity: 250, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 100 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 30 },
      { ingredientCode: 'rice_white', unitCode: 'g', quantity: 160, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 40 },
      { ingredientCode: 'vinegar_table_9', unitCode: 'ml', quantity: 3, isOptional: true },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
      // Вода для варки риса (~2 объёма на 160 г крупы).
      { ingredientCode: 'water', unitCode: 'ml', quantity: 320 },
    ],
    steps: [
      { textRu: 'Рис отварить в подсоленной воде 12 минут, откинуть на дуршлаг.', minutes: 15 },
      { textRu: 'Морковь натереть, лук нарезать; пассеровать с томатной пастой 10 минут.', minutes: 12 },
      { textRu: 'Выложить рыбу к овощам, тушить под крышкой 15 минут.', minutes: 15 },
    ],
    tags: ['high_protein', 'gluten_free', 'low_calorie'], equipment: ['skillet', 'saucepan', 'colander', 'grater'],
  },
  {
    slug: 'beef-goulash-with-buckwheat', titleRu: 'Гуляш из говядины с гречкой',
    descriptionRu: 'Гуляш с томатной пастой и луком, подаётся с гречкой. Готовится впрок на 2–3 порции.',
    category: 'MAIN', cuisine: 'венгерская', servingsDefault: 2, cookMinutes: 75, prepMinutes: 15,
    difficulty: 'MEDIUM', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'beef_lean', unitCode: 'g', quantity: 250, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'buckwheat', unitCode: 'g', quantity: 180, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 60 },
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 30 },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 22 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.25, isOptional: true },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.6 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.2 },
      // Вода по шагам рецепта (250 мл на закладку) + вода для варки гречки.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 620 },
    ],
    steps: [
      { textRu: 'Говядину нарезать кубиком и обжарить на сильном огне 8 минут.', minutes: 10 },
      { textRu: 'Добавить лук и морковь, жарить ещё 8 минут.', minutes: 8 },
      { textRu: 'Положить томатную пасту и 250 мл воды, тушить под крышкой 45 минут.', minutes: 50 },
      { textRu: 'Гречку отварить 15 минут и подать с гуляшом.', minutes: 15 },
    ],
    tags: ['high_protein', 'batch_cooking', 'meal_prep', 'freezer_ok', 'gluten_free'], equipment: ['skillet', 'saucepan'],
  },
  {
    slug: 'chicken-liver-with-rice', titleRu: 'Куриная печень в сметане с рисом',
    descriptionRu: 'Быстрое и очень бюджетное блюдо: куриная печень, тушёная со сметаной и луком, к рису.',
    category: 'MAIN', cuisine: 'русская', servingsDefault: 2, cookMinutes: 30, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'chicken_liver', unitCode: 'g', quantity: 250, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'rice_white', unitCode: 'g', quantity: 180, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'sour_cream_15', unitCode: 'g', quantity: 60 },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 15 },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.5 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
      // Вода по шагам рецепта (80 мл на закладку) + вода для варки риса.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 440 },
    ],
    steps: [
      { textRu: 'Рис отварить в подсоленной воде 12 минут.', minutes: 15 },
      { textRu: 'Печень обжарить с нарезанным луком 10 минут.', minutes: 12 },
      { textRu: 'Добавить сметану и 80 мл воды, тушить под крышкой 12 минут.', minutes: 12 },
    ],
    tags: ['budget', 'high_protein', 'gluten_free'], equipment: ['skillet', 'saucepan'],
  },
  {
    slug: 'pork-tenderloin-with-bulgur', titleRu: 'Корейка свиная с булгуром и овощами',
    descriptionRu: 'Постная корейка, обжаренная с перцем и луком, подаётся с булгуром.',
    category: 'MAIN', cuisine: 'домашняя', servingsDefault: 2, cookMinutes: 35, prepMinutes: 15,
    difficulty: 'MEDIUM', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'pork_tenderloin', unitCode: 'g', quantity: 250, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'bulgur', unitCode: 'g', quantity: 170, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'bell_pepper', unitCode: 'g', quantity: 120 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 60 },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 20 },
      { ingredientCode: 'soy_sauce', unitCode: 'ml', quantity: 15, note: 'вместо части соли' },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.5 },
      // Вода для варки булгура (~2 объёма на 170 г крупы).
      { ingredientCode: 'water', unitCode: 'ml', quantity: 340 },
    ],
    steps: [
      { textRu: 'Булгур варить 12 минут в подсоленной воде.', minutes: 14 },
      { textRu: 'Корейку нарезать медальонами и обжарить по 5 минут с каждой стороны.', minutes: 12 },
      { textRu: 'Добавить нарезанные перец и лук, влить соевый соус, готовить 8 минут.', minutes: 9 },
    ],
    tags: ['high_protein', 'meal_prep'], equipment: ['skillet', 'saucepan', 'knife'],
  },
  {
    slug: 'lentils-with-rice-vegan', titleRu: 'Чечевица с рисом (без мясного)',
    descriptionRu: 'Полноценный растительный белок: чечевица с рисом, морковью и томатом. Дёшево и надолго насыщает.',
    category: 'MAIN', cuisine: 'ближневосточная', servingsDefault: 2, cookMinutes: 35, prepMinutes: 10,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'lentils_green', unitCode: 'g', quantity: 170, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'rice_brown', unitCode: 'g', quantity: 150, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 60 },
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 25 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 18 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.25, isOptional: true },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
      // Вода для варки чечевицы и бурого риса (~2 объёма на 320 г крупы/бобовых).
      { ingredientCode: 'water', unitCode: 'ml', quantity: 640 },
    ],
    steps: [
      { textRu: 'Чечевицу варить 20 минут в подсоленной воде.', minutes: 22 },
      { textRu: 'Бурый рис варить отдельно 25 минут.', minutes: 27 },
      { textRu: 'Пассеровать лук и морковь с томатной пастой 8 минут, смешать с чечевицей и рисом.', minutes: 10 },
    ],
    tags: ['vegan', 'vegetarian', 'high_protein', 'gluten_free', 'budget', 'batch_cooking'], equipment: ['saucepan', 'skillet'],
  },
  {
    slug: 'chickpea-veg-stew-with-rice', titleRu: 'Рагу из нута с овощами и рисом',
    descriptionRu: 'Овощное рагу с нутом и бурым рисом: много клетчатки, готовится в одной кастрюле.',
    category: 'MAIN', cuisine: 'средиземноморская', servingsDefault: 2, cookMinutes: 50, prepMinutes: 15,
    difficulty: 'MEDIUM', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'chickpeas_dry', unitCode: 'g', quantity: 150, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'rice_brown', unitCode: 'g', quantity: 140, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'zucchini', unitCode: 'g', quantity: 120 },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 50 },
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 25 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 20 },
      { ingredientCode: 'dried_herb_mix', unitCode: 'g', quantity: 1 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.2 },
      // Вода для варки нута и бурого риса (~2 объёма на 290 г крупы/бобовых).
      { ingredientCode: 'water', unitCode: 'ml', quantity: 580 },
    ],
    steps: [
      { textRu: 'Нут замочить на ночь и варить 35 минут до мягкости.', minutes: 38 },
      { textRu: 'Бурый рис отварить 25 минут.', minutes: 27 },
      { textRu: 'Овощи нарезать, тушить с томатной пастой и травами 15 минут.', minutes: 16 },
      { textRu: 'Смешать нут, рис и овощи, прогреть 5 минут.', minutes: 5 },
    ],
    tags: ['vegan', 'vegetarian', 'gluten_free', 'batch_cooking', 'budget'], equipment: ['pot_3l', 'saucepan', 'knife'],
  },
  {
    slug: 'eggplant-and-zucchini-hot-pot', titleRu: 'Овощное рагу с баклажаном и кабачком',
    descriptionRu: 'Тёплое овощное блюдо на ужин с картофелем; легко масштабируется на неделю.',
    category: 'MAIN', cuisine: 'кавказская', servingsDefault: 2, cookMinutes: 45, prepMinutes: 20,
    difficulty: 'MEDIUM', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'eggplant', unitCode: 'g', quantity: 300, isMain: true },
      { ingredientCode: 'zucchini', unitCode: 'g', quantity: 250, isMain: true },
      // Овощное рагу без зерна: калорийность догоняется картофелем и маслом.
      { ingredientCode: 'potato', unitCode: 'g', quantity: 450 },
      { ingredientCode: 'tomato', unitCode: 'g', quantity: 160 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 70 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.25, isOptional: true },
      // Овощи обжариваются и тушатся на масле — по шагам рецепта его нужно
      // заметно больше, чем "кухонные" 9 мл на порцию (~30 мл на порцию).
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 65 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.2 },
      // Овощи тушатся под крышкой; вода, выделяющаяся из баклажана, кабачка и
      // помидора, остаётся в блюде — учитываем её как явный ингредиент.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 150 },
    ],
    steps: [
      { textRu: 'Баклажан нарезать кубиком и посолить на 10 минут, затем промыть.', minutes: 12 },
      { textRu: 'Картофель и кабачок нарезать, обжарить с луком 12 минут.', minutes: 14 },
      { textRu: 'Добавить баклажан, нарезанный помидор и чеснок; тушить под крышкой 20 минут.', minutes: 22 },
    ],
    tags: ['vegan', 'vegetarian', 'low_calorie', 'gluten_free', 'batch_cooking'], equipment: ['pot_3l', 'knife', 'cutting_board'],
  },
  {
    slug: 'shrimp-pasta-with-tomato', titleRu: 'Паста с креветками и томатами',
    descriptionRu: 'Быстрый ужин: спагетти с креветками, чесноком и помидорами. 25 минут от начала до конца.',
    category: 'MAIN', cuisine: 'итальянская', servingsDefault: 2, cookMinutes: 20, prepMinutes: 10,
    difficulty: 'MEDIUM', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'shrimp', unitCode: 'g', quantity: 220, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'spaghetti_durum', unitCode: 'g', quantity: 210, isMain: true, substituteGroup: 'grain' },
      { ingredientCode: 'tomato', unitCode: 'g', quantity: 200 },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.33 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 25 },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.5 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
      // Вода для варки спагетти al dente (~2 объёма на 210 г крупы).
      { ingredientCode: 'water', unitCode: 'ml', quantity: 420 },
    ],
    steps: [
      { textRu: 'Спагетти отварить al dente в подсоленной воде 9 минут.', minutes: 10 },
      { textRu: 'На масле обжарить чеснок и нарезанные помидоры 6 минут.', minutes: 7 },
      { textRu: 'Добавить креветки, готовить 4 минуты; смешать с пастой.', minutes: 5 },
    ],
    tags: ['high_protein', 'quick'], equipment: ['saucepan', 'skillet'],
  },

  // ── Салаты и гарниры ──
  {
    slug: 'greek-salad-with-cheese', titleRu: 'Салат с моцареллой, томатами и огурцом',
    descriptionRu: 'Свежий салат с сыром, помидорами, огурцом и оливковым маслом. Заправка без сахара.',
    category: 'SALAD', cuisine: 'греческая', servingsDefault: 2, cookMinutes: 0, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'mozzarella', unitCode: 'g', quantity: 90, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'tomato', unitCode: 'g', quantity: 150, isMain: true },
      { ingredientCode: 'cucumber', unitCode: 'g', quantity: 110 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 25, isOptional: true },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 15 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 0.6 },
    ],
    steps: [
      { textRu: 'Помидоры и огурец нарезать крупными кусками, сыр — кубиком.', minutes: 10 },
      { textRu: 'Смешать, полить оливковым маслом, посолить; по желанию добавить кольца лука.', minutes: 5 },
    ],
    tags: ['vegetarian', 'low_calorie', 'quick', 'gluten_free'], equipment: ['knife', 'cutting_board', 'mixing_bowl'],
  },
  {
    slug: 'tuna-bean-salad', titleRu: 'Салат с тунцом, фасолью и овощами',
    descriptionRu: 'Белковый салат из консервированного тунца и красной фасоли. Собирается за 15 минут, хорошо хранится сутки.',
    category: 'SALAD', cuisine: 'домашняя', servingsDefault: 2, cookMinutes: 0, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: false, isVegan: false,
    ingredients: [
      { ingredientCode: 'tuna_canned', unitCode: 'g', quantity: 140, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'beans_red_dry', unitCode: 'g', quantity: 80, isMain: true, note: 'вес сухого зерна; готового примерно вдвое больше' },
      { ingredientCode: 'tomato', unitCode: 'g', quantity: 120 },
      { ingredientCode: 'cucumber', unitCode: 'g', quantity: 90 },
      { ingredientCode: 'leaf_lettuce', unitCode: 'g', quantity: 40 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 12 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 0.6 },
      // Фасоль варится в воде: сухое зерно набирает примерно двойной вес.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 80 },
    ],
    steps: [
      { textRu: 'Фасоль замочить на ночь и отварить 60 минут до мягкости, остудить.', minutes: 70 },
      { textRu: 'Овощи нарезать, смешать с фасолью и тунцом, заправить маслом и посолить.', minutes: 12 },
    ],
    tags: ['high_protein', 'meal_prep', 'gluten_free'], equipment: ['saucepan', 'knife', 'mixing_bowl'],
  },
  {
    slug: 'cabbage-and-beet-salad-oil', titleRu: 'Салат из свежей капусты и свёклы',
    descriptionRu: 'Хрустящий салат с заправкой из оливкового масла. Много клетчатки, минимум калорий.',
    category: 'SALAD', cuisine: 'русская', servingsDefault: 2, cookMinutes: 0, prepMinutes: 20,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'cabbage', unitCode: 'g', quantity: 200, isMain: true },
      { ingredientCode: 'beetroot', unitCode: 'g', quantity: 150, isMain: true },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 30 },
      { ingredientCode: 'vinegar_table_9', unitCode: 'ml', quantity: 3, isOptional: true },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1 },
    ],
    steps: [
      { textRu: 'Свёклу отварить до готовности (45 минут) и остудить.', minutes: 48 },
      { textRu: 'Капусту нашинковать и помять с солью; свёклу и морковь натереть.', minutes: 15 },
      { textRu: 'Смешать, заправить маслом и уксусом.', minutes: 3 },
    ],
    tags: ['vegan', 'vegetarian', 'low_calorie', 'gluten_free'], equipment: ['saucepan', 'grater', 'mixing_bowl'],
  },
  {
    slug: 'vinegret-lean', titleRu: 'Винегрет постный',
    descriptionRu: 'Традиционный винегрет со свёклой, фасолью и квашеной капустой на подсолнечном масле.',
    category: 'SALAD', cuisine: 'русская', servingsDefault: 3, cookMinutes: 50, prepMinutes: 20,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'beetroot', unitCode: 'g', quantity: 150, isMain: true },
      { ingredientCode: 'potato', unitCode: 'g', quantity: 180, isMain: true },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'beans_red_dry', unitCode: 'g', quantity: 80, note: 'вес сухого зерна' },
      { ingredientCode: 'sauerkraut', unitCode: 'g', quantity: 80 },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 35, isOptional: true },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 25 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 0.8 },
      // Фасоль варится в воде: сухое зерно набирает примерно двойной вес.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 80 },
    ],
    steps: [
      { textRu: 'Свёклу, картофель и морковь отварить по отдельности и остудить.', minutes: 55 },
      { textRu: 'Фасоль отварить до мягкости (60 минут после замачивания).', minutes: 62 },
      { textRu: 'Все компоненты нарезать кубиком, смешать с капустой и маслом.', minutes: 15 },
    ],
    tags: ['vegan', 'vegetarian', 'batch_cooking', 'gluten_free', 'budget'], equipment: ['saucepan', 'knife', 'mixing_bowl'],
  },
  {
    slug: 'broccoli-side-with-garlic', titleRu: 'Брокколи с чесноком на гарнир',
    descriptionRu: 'Простой низкокалорийный гарнир: брокколи, обжаренная с чесноком и оливковым маслом.',
    category: 'SIDE', cuisine: 'европейская', servingsDefault: 1, cookMinutes: 12, prepMinutes: 8,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'broccoli', unitCode: 'g', quantity: 250, isMain: true },
      { ingredientCode: 'garlic', unitCode: 'clove', quantity: 0.33 },
      // Брокколи обжаривается на масле — по шагам рецепта нужно ~1.5 ст. л. на порцию.
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 22 },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.4 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 0.7 },
    ],
    steps: [
      { textRu: 'Брокколи разобрать на соцветия и отварить 5 минут, откинуть на дуршлаг.', minutes: 7 },
      { textRu: 'На масле обжарить чеснок 1 минуту, добавить брокколи и готовить 4 минуты.', minutes: 6 },
    ],
    tags: ['vegan', 'vegetarian', 'low_calorie', 'quick', 'gluten_free'], equipment: ['saucepan', 'skillet', 'colander'],
  },
  {
    slug: 'baked-potato-herbs', titleRu: 'Картофель, запечённый с травами',
    descriptionRu: 'Гарнир из картофеля с подсолнечным маслом и сухими травами. Без глютена и лактозы.',
    category: 'SIDE', cuisine: 'домашняя', servingsDefault: 2, cookMinutes: 40, prepMinutes: 15,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'potato', unitCode: 'g', quantity: 400, isMain: true },
      { ingredientCode: 'oil_sunflower', unitCode: 'ml', quantity: 25 },
      { ingredientCode: 'dried_herb_mix', unitCode: 'g', quantity: 1.5 },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.5 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 1.5 },
    ],
    steps: [
      { textRu: 'Картофель очистить и нарезать дольками.', minutes: 12 },
      { textRu: 'Смешать с маслом, травами, солью и перцем.', minutes: 4 },
      { textRu: 'Запекать при 200 °C 38 минут до румяной корочки.', minutes: 38 },
    ],
    tags: ['vegan', 'vegetarian', 'gluten_free', 'budget'], equipment: ['baking_dish', 'oven', 'peeler'],
  },

  // ── Перекусы и десерты ──
  {
    slug: 'cottage-snack-with-raisins', titleRu: 'Творог с изюмом (перекус)',
    descriptionRu: 'Белковый перекус из творога с изюмом. Ничего готовить не нужно.',
    category: 'SNACK', cuisine: 'домашняя', servingsDefault: 2, cookMinutes: 0, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'cottage_5', unitCode: 'g', quantity: 260, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'raisins', unitCode: 'g', quantity: 45 },
      { ingredientCode: 'apple', unitCode: 'g', quantity: 120, isOptional: true },
    ],
    steps: [
      { textRu: 'Творог выложить в миску, добавить изюм и нарезанное яблоко.', minutes: 5 },
    ],
    tags: ['high_protein', 'vegetarian', 'quick', 'gluten_free'], equipment: ['mixing_bowl'],
  },
  {
    slug: 'yogurt-apple-snack', titleRu: 'Йогурт с яблоком и семенами подсолнечника',
    descriptionRu: 'Лёгкий перекус: натуральный йогурт, яблоко и семечки. Без орехов и без добавленного сахара.',
    category: 'SNACK', cuisine: 'домашняя', servingsDefault: 2, cookMinutes: 0, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'yogurt_natural_2', unitCode: 'g', quantity: 200, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'apple', unitCode: 'g', quantity: 150 },
      { ingredientCode: 'sunflower_seeds', unitCode: 'g', quantity: 55 },
    ],
    steps: [
      { textRu: 'Яблоко нарезать кубиком, смешать с йогуртом и семечками.', minutes: 5 },
    ],
    tags: ['vegetarian', 'low_calorie', 'nut_free', 'quick'], equipment: ['mixing_bowl', 'knife'],
  },
  {
    slug: 'peanut-butter-toast-rye', titleRu: 'Ржаной тост с арахисовой пастой и бананом',
    descriptionRu: 'Быстрый перекус или второй завтрак: ржаной хлеб, арахисовая паста и банан.',
    category: 'SNACK', cuisine: 'домашняя', servingsDefault: 2, cookMinutes: 3, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'bread_wholegrain', unitCode: 'g', quantity: 100, isMain: true },
      { ingredientCode: 'peanut_butter', unitCode: 'g', quantity: 50, isMain: true },
      { ingredientCode: 'banana', unitCode: 'g', quantity: 120 },
    ],
    steps: [
      { textRu: 'Хлеб подсушить в течение 3 минут.', minutes: 3 },
      { textRu: 'Намазать арахисовой пастой, выложить нарезанный банан.', minutes: 4 },
    ],
    tags: ['vegan', 'vegetarian', 'quick'], equipment: ['skillet', 'knife'],
  },
  {
    slug: 'apple-cottage-dessert', titleRu: 'Запечённое яблоко с творогом',
    descriptionRu: 'Тёплый десерт: яблоко, фаршированное творогом, с корицей из смеси трав. 25 минут в духовке.',
    category: 'DESSERT', cuisine: 'домашняя', servingsDefault: 3, cookMinutes: 25, prepMinutes: 10,
    difficulty: 'EASY', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'apple', unitCode: 'g', quantity: 300, isMain: true },
      { ingredientCode: 'cottage_9', unitCode: 'g', quantity: 240, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'honey', unitCode: 'g', quantity: 45, isOptional: true },
      { ingredientCode: 'raisins', unitCode: 'g', quantity: 40, isOptional: true },
    ],
    steps: [
      { textRu: 'У яблок вырезать сердцевину.', minutes: 6 },
      { textRu: 'Творог смешать с мёдом и изюмом, наполнить яблоки.', minutes: 6 },
      { textRu: 'Запекать при 180 °C 22 минуты.', minutes: 22 },
    ],
    tags: ['vegetarian', 'gluten_free'], equipment: ['baking_dish', 'oven', 'mixing_bowl'],
  },
  {
    slug: 'cocoa-cottage-pudding', titleRu: 'Творожный пудинг с какао',
    descriptionRu: 'Десертный пудинг из творога с какао и желатином. Готовится заранее и держится в холодильнике 2 дня.',
    category: 'DESSERT', cuisine: 'домашняя', servingsDefault: 3, cookMinutes: 10, prepMinutes: 20,
    difficulty: 'MEDIUM', isVegetarian: true, isVegan: false,
    ingredients: [
      { ingredientCode: 'cottage_5', unitCode: 'g', quantity: 300, isMain: true, substituteGroup: 'protein' },
      { ingredientCode: 'milk_25', unitCode: 'ml', quantity: 200 },
      { ingredientCode: 'cocoa_powder', unitCode: 'g', quantity: 20 },
      { ingredientCode: 'sugar_white', unitCode: 'g', quantity: 45, isOptional: true },
      { ingredientCode: 'gelatin', unitCode: 'g', quantity: 6 },
      // Желатин замачивается в 30 мл молока и разводится оставшимся молоком;
      // по шагам рецепта на форму уходит ещё ~120 мл жидкости.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 120 },
    ],
    steps: [
      { textRu: 'Желатин замочить в 30 мл холодного молока на 10 минут.', minutes: 12 },
      { textRu: 'Творог пюрировать блендером с оставшимся молоком, какао и сахаром.', minutes: 8 },
      { textRu: 'Ввести растворённый желатин, разлить по формам и охладить 3 часа.', minutes: 10 },
    ],
    tags: ['vegetarian', 'batch_cooking', 'gluten_free'], equipment: ['blender', 'mixing_bowl', 'measuring_cup'],
  },

  // ── Соус и напиток ──
  {
    slug: 'tomato-herb-sauce', titleRu: 'Томатный соус с травами',
    descriptionRu: 'Базовый томатный соус к пасте, рису и овощам. Из томатной пасты и лука, без добавленного сахара.',
    category: 'SAUCE', cuisine: 'итальянская', servingsDefault: 4, cookMinutes: 20, prepMinutes: 8,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'tomato_paste', unitCode: 'g', quantity: 35, isMain: true },
      { ingredientCode: 'onion', unitCode: 'g', quantity: 40 },
      { ingredientCode: 'carrot', unitCode: 'g', quantity: 25 },
      { ingredientCode: 'oil_olive', unitCode: 'ml', quantity: 7 },
      { ingredientCode: 'dried_herb_mix', unitCode: 'g', quantity: 1.5 },
      { ingredientCode: 'black_pepper', unitCode: 'g', quantity: 0.4 },
      { ingredientCode: 'salt_table', unitCode: 'g', quantity: 0.8 },
      // Вода по шагам рецепта (250 мл на закладку); соус уваривается примерно вдвое.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 125 },
    ],
    steps: [
      { textRu: 'Лук и морковь нарезать и пассеровать на масле 8 минут.', minutes: 10 },
      { textRu: 'Добавить томатную пасту, обжаривать 3 минуты.', minutes: 4 },
      { textRu: 'Влить 250 мл воды, добавить травы и варить 10 минут.', minutes: 10 },
    ],
    tags: ['vegan', 'vegetarian', 'gluten_free', 'batch_cooking', 'budget'], equipment: ['saucepan', 'knife'],
  },
  {
    slug: 'berry-compote-no-sugar', titleRu: 'Компот из слив без добавленного сахара',
    descriptionRu: 'Напиток из слив с минимумом сахара. Варится впрок на 2 дня.',
    category: 'DRINK', cuisine: 'русская', servingsDefault: 4, cookMinutes: 20, prepMinutes: 5,
    difficulty: 'EASY', isVegetarian: true, isVegan: true,
    ingredients: [
      { ingredientCode: 'plum', unitCode: 'g', quantity: 180, isMain: true },
      { ingredientCode: 'sugar_white', unitCode: 'g', quantity: 10, isOptional: true },
      // Вода по шагам рецепта (350 мл на закладку) — напиток целиком жидкий.
      { ingredientCode: 'water', unitCode: 'ml', quantity: 350 },
    ],
    steps: [
      { textRu: 'Сливы нарезать дольками и залить 350 мл воды.', minutes: 4 },
      { textRu: 'Довести до кипения, добавить сахар и варить 15 минут; настоять 20 минут.', minutes: 16 },
    ],
    tags: ['vegan', 'vegetarian', 'low_calorie', 'gluten_free', 'batch_cooking'], equipment: ['saucepan', 'measuring_cup'],
  },
];

// ───────────────────────────────Сети и магазины─────────────────────
// deliveryFeeKopecks / minOrderKopecks — демонстрационные значения доставки.

export const retailers: RetailerSeed[] = [
  {
    code: 'magnit', nameRu: 'Магнит', adapterKey: 'magnit', providerKind: 'DEMO',
    baseUrl: null, requiresApiKey: false,
    deliveryFeeKopecks: 14900, minOrderKopecks: 50000, deliveryAvailable: true,
    stores: [
      { externalStoreId: 'mgn-msk-001', nameRu: 'Магнит у дома, ул. Академика Янгеля, 7', city: 'Москва', region: 'Москва', address: 'ул. Академика Янгеля, 7' },
      { externalStoreId: 'mgn-msk-002', nameRu: 'Магнит у дома, Ленинский проспект, 110', city: 'Москва', region: 'Москва', address: 'Ленинский проспект, 110' },
    ],
  },
  {
    code: 'yarche', nameRu: 'Ярче', adapterKey: 'yarche', providerKind: 'DEMO',
    baseUrl: null, requiresApiKey: false,
    deliveryFeeKopecks: null, minOrderKopecks: null, deliveryAvailable: false,
    stores: [
      { externalStoreId: 'yar-msk-001', nameRu: 'Ярче, ул. Профсоюзная, 42', city: 'Москва', region: 'Москва', address: 'ул. Профсоюзная, 42' },
    ],
  },
  {
    code: 'pyaterochka', nameRu: 'Пятёрочка', adapterKey: 'pyaterochka', providerKind: 'DEMO',
    baseUrl: null, requiresApiKey: false,
    deliveryFeeKopecks: 9900, minOrderKopecks: 40000, deliveryAvailable: true,
    stores: [
      { externalStoreId: 'p5-msk-001', nameRu: 'Пятёрочка, ул. Миклухо-Маклая, 8', city: 'Москва', region: 'Москва', address: 'ул. Миклухо-Маклая, 8' },
      { externalStoreId: 'p5-msk-002', nameRu: 'Пятёрочка, ул. Вавилова, 15', city: 'Москва', region: 'Москва', address: 'ул. Вавилова, 15' },
    ],
  },
  {
    code: 'samokat', nameRu: 'Самокат', adapterKey: 'samokat', providerKind: 'DEMO',
    baseUrl: null, requiresApiKey: false,
    deliveryFeeKopecks: 0, minOrderKopecks: 30000, deliveryAvailable: true,
    stores: [
      { externalStoreId: 'sam-msk-001', nameRu: 'Самокат, даркстор ул. Обручева, 34', city: 'Москва', region: 'Москва', address: 'ул. Обручева, 34' },
    ],
  },
];

// ───────────────────────────Демо-каталог (108 позиций)──────────────
// ЦЕНЫ ДЕМОНСТРАЦИОННЫЕ (sourceType = DEMO): не данные сетей, подобраны по
// порядку величин розничных цен РФ (ориентир 2026 г.). Часть товаров намеренно
// представлена в разных сетях с РАЗНОЙ ценой — это вход для тестов оптимизатора.

export const products: ProductSeed[] = [
  // ── Крупы и бакалея ──
  {
    externalProductId: 'mgn-buckwheat-900', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Крупа гречневая ядрица, 900 г', brand: 'ГранМал', category: 'grocery', barcode: '4600000000101',
    unitCode: 'g', packageQuantity: 900, packageGrams: 900, packageMl: null,
    compositionRu: 'Гречневая крупа ядрица.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 10590, availabilityStatus: 'IN_STOCK', quantityHint: 40,
    nutrition: { kcal: 343, proteinG: 12.6, fatG: 3.3, carbsG: 68.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'buckwheat', matchScore: 1.0, linkNote: 'Прямое соответствие ингредиенту',
  },
  {
    externalProductId: 'p5-buckwheat-800', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Гречка ядрица, 800 г', brand: '365 дней', category: 'grocery', barcode: '4600000000102',
    unitCode: 'g', packageQuantity: 800, packageGrams: 800, packageMl: null,
    compositionRu: 'Гречневая крупа ядрица.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 8990, availabilityStatus: 'IN_STOCK', quantityHint: 25,
    nutrition: { kcal: 343, proteinG: 12.6, fatG: 3.3, carbsG: 68.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'buckwheat', matchScore: 1.0, linkNote: 'Та же позиция дешевле в другой сети',
  },
  {
    externalProductId: 'sam-buckwheat-900', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Гречка ядрица, 900 г', brand: 'Красная цена', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 900, packageGrams: 900, packageMl: null,
    compositionRu: 'Гречневая крупа ядрица.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12490, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 343, proteinG: 12.6, fatG: 3.3, carbsG: 68.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'buckwheat', matchScore: 1.0, linkNote: 'Самая дорогая сеть для этой позиции',
  },
  {
    externalProductId: 'mgn-oats-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Хлопья овсяные геркулес, 500 г', brand: 'Увелка', category: 'grocery', barcode: '4600000000103',
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Овсяные хлопья.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 8990, availabilityStatus: 'IN_STOCK', quantityHint: 30,
    nutrition: { kcal: 379, proteinG: 13.1, fatG: 6.2, carbsG: 61.4, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['gluten_wheat'], ingredientCode: 'oat_flakes', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-oats-400', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Хлопья овсяные, 400 г', brand: '365 дней', category: 'grocery', barcode: '4600000000104',
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Овсяные хлопья.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6490, availabilityStatus: 'IN_STOCK', quantityHint: 18,
    nutrition: { kcal: 379, proteinG: 13.1, fatG: 6.2, carbsG: 61.4, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['gluten_wheat'], ingredientCode: 'oat_flakes', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-rice-900', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Рис длиннозёрный, 900 г', brand: 'ГранМал', category: 'grocery', barcode: '4600000000105',
    unitCode: 'g', packageQuantity: 900, packageGrams: 900, packageMl: null,
    compositionRu: 'Рис шлифованный длиннозёрный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11990, availabilityStatus: 'IN_STOCK', quantityHint: 35,
    nutrition: { kcal: 358, proteinG: 7.0, fatG: 1.0, carbsG: 77.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'rice_white', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-rice-900', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Рис длиннозёрный, 900 г', brand: 'Красная цена', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 900, packageGrams: 900, packageMl: null,
    compositionRu: 'Рис шлифованный длиннозёрный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13490, availabilityStatus: 'LOW_STOCK', quantityHint: 3,
    nutrition: { kcal: 358, proteinG: 7.0, fatG: 1.0, carbsG: 77.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'rice_white', matchScore: 1.0, linkNote: 'Дороже и с остатком 3 шт.',
  },
  {
    externalProductId: 'mgn-pasta-450', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Макароны спираль из твёрдых сортов, 450 г', brand: 'Barilla', category: 'grocery', barcode: '4600000000106',
    unitCode: 'g', packageQuantity: 450, packageGrams: 450, packageMl: null,
    compositionRu: 'Мука из твёрдых сортов пшеницы, вода.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 22,
    nutrition: { kcal: 349, proteinG: 10.4, fatG: 1.0, carbsG: 71.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['gluten_wheat'], ingredientCode: 'pasta_durum', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-spaghetti-450', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Спагетти из твёрдых сортов пшеницы, 450 г', brand: '365 дней', category: 'grocery', barcode: '4600000000107',
    unitCode: 'g', packageQuantity: 450, packageGrams: 450, packageMl: null,
    compositionRu: 'Мука из твёрдых сортов пшеницы, вода.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 7490, availabilityStatus: 'IN_STOCK', quantityHint: 28,
    nutrition: { kcal: 349, proteinG: 10.4, fatG: 1.0, carbsG: 71.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['gluten_wheat'], ingredientCode: 'spaghetti_durum', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-lentils-red-450', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Чечевица красная колотая, 450 г', brand: 'Nuts&Products', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 450, packageGrams: 450, packageMl: null,
    compositionRu: 'Чечевица красная колотая.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 14,
    nutrition: { kcal: 345, proteinG: 24.0, fatG: 1.1, carbsG: 60.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'lentils_red', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-lentils-green-400', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Чечевица зелёная, 400 г', brand: 'ГранМал', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Чечевица зелёная.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11290, availabilityStatus: 'IN_STOCK', quantityHint: 16,
    nutrition: { kcal: 345, proteinG: 24.0, fatG: 1.1, carbsG: 60.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'lentils_green', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-chickpeas-400', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Нут сушёный, 400 г', brand: 'Nuts&Products', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Нут сушёный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 15990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 364, proteinG: 19.3, fatG: 6.0, carbsG: 55.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'chickpeas_dry', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-beans-red-450', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Фасоль красная, 450 г', brand: '365 дней', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 450, packageGrams: 450, packageMl: null,
    compositionRu: 'Фасоль красная сушёная.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12490, availabilityStatus: 'IN_STOCK', quantityHint: 20,
    nutrition: { kcal: 292, proteinG: 21.5, fatG: 2.0, carbsG: 47.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'beans_red_dry', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-quinoa-350', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Киноа белая, 350 г', brand: 'Nuts&Products', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 350, packageGrams: 350, packageMl: null,
    compositionRu: 'Киноа белая.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 21990, availabilityStatus: 'IN_STOCK', quantityHint: 7,
    nutrition: { kcal: 368, proteinG: 14.1, fatG: 6.1, carbsG: 64.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу)' },
    allergens: [], ingredientCode: 'quinoa', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-bulgur-400', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Булгур, 400 г', brand: 'Nuts&Products', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Булгур (пшеница термообработанная).', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 16990, availabilityStatus: 'IN_STOCK', quantityHint: 6,
    nutrition: { kcal: 342, proteinG: 12.0, fatG: 1.5, carbsG: 63.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу)' },
    allergens: ['gluten_wheat'], ingredientCode: 'bulgur', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-rice-brown-400', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Рис бурый нешлифованный, 400 г', brand: 'Nuts&Products', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Рис бурый нешлифованный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 17990, availabilityStatus: 'IN_STOCK', quantityHint: 8,
    nutrition: { kcal: 350, proteinG: 7.5, fatG: 2.5, carbsG: 73.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу)' },
    allergens: [], ingredientCode: 'rice_brown', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-walnuts-300', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Орех грецкий очищенный, 300 г', brand: 'Nuts&Products', category: 'nuts', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Ядро грецкого ореха.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 28990, availabilityStatus: 'IN_STOCK', quantityHint: 10,
    nutrition: { kcal: 654, proteinG: 15.2, fatG: 65.2, carbsG: 7.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['tree_nuts'], ingredientCode: 'walnuts', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-sunflower-seeds-300', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Семена подсолнечника очищенные, 300 г', brand: 'Nuts&Products', category: 'nuts', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Семена подсолнечника очищенные.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 15,
    nutrition: { kcal: 578, proteinG: 20.7, fatG: 49.9, carbsG: 16.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'sunflower_seeds', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-pumpkin-seeds-250', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Семена тыквы очищенные, 250 г', brand: 'Nuts&Products', category: 'nuts', barcode: null,
    unitCode: 'g', packageQuantity: 250, packageGrams: 250, packageMl: null,
    compositionRu: 'Семена тыквы очищенные.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 16990, availabilityStatus: 'IN_STOCK', quantityHint: 8,
    nutrition: { kcal: 559, proteinG: 30.2, fatG: 49.1, carbsG: 12.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу)' },
    allergens: [], ingredientCode: 'pumpkin_seeds', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-peanut-butter-350', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Паста арахисовая, 350 г', brand: 'Snack Protocol', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 350, packageGrams: 350, packageMl: null,
    compositionRu: 'Арахис жареный, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 24990, availabilityStatus: 'IN_STOCK', quantityHint: 11,
    nutrition: { kcal: 588, proteinG: 25.0, fatG: 50.0, carbsG: 16.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['peanut'], ingredientCode: 'peanut_butter', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-bread-rye-400', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Хлеб ржаной «Нарезной», 400 г', brand: 'Хлебозавод №1', category: 'bakery', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Мука ржаная обдирная, мука пшеничная, вода, соль, сахар.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 5990, availabilityStatus: 'IN_STOCK', quantityHint: 24,
    nutrition: { kcal: 256, proteinG: 6.5, fatG: 1.9, carbsG: 48.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['gluten_wheat'], ingredientCode: 'bread_rye', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-bread-wholegrain-320', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Хлеб цельнозерновой, 320 г', brand: '365 дней', category: 'bakery', barcode: null,
    unitCode: 'g', packageQuantity: 320, packageGrams: 320, packageMl: null,
    compositionRu: 'Мука пшеничная цельнозерновая, вода, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6990, availabilityStatus: 'IN_STOCK', quantityHint: 17,
    nutrition: { kcal: 247, proteinG: 8.0, fatG: 2.5, carbsG: 45.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['gluten_wheat'], ingredientCode: 'bread_wholegrain', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-sugar-1000', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Сахар-песок, 1 кг', brand: 'Красная цена', category: 'grocery', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Сахар-песок.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9490, availabilityStatus: 'IN_STOCK', quantityHint: 30,
    nutrition: { kcal: 387, proteinG: 0.0, fatG: 0.0, carbsG: 99.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'sugar_white', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-salt-1000', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Соль пищевая каменная, 1 кг', brand: 'Аист', category: 'grocery', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Соль пищевая.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 4990, availabilityStatus: 'IN_STOCK', quantityHint: 40,
    nutrition: { kcal: 0, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'salt_table', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-oil-sunflower-1000', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Масло подсолнечное рафинированное, 1 л', brand: 'Олейна', category: 'oils', barcode: null,
    unitCode: 'l', packageQuantity: 1, packageGrams: 900, packageMl: 1000,
    compositionRu: 'Масло подсолнечное рафинированное дезодорированное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 26,
    nutrition: { kcal: 899, proteinG: 0.0, fatG: 99.9, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'oil_sunflower', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-oil-sunflower-1000', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Масло подсолнечное рафинированное, 1 л', brand: 'Красная цена', category: 'oils', barcode: null,
    unitCode: 'l', packageQuantity: 1, packageGrams: 900, packageMl: 1000,
    compositionRu: 'Масло подсолнечное рафинированное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 15990, availabilityStatus: 'IN_STOCK', quantityHint: 14,
    nutrition: { kcal: 899, proteinG: 0.0, fatG: 99.9, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'oil_sunflower', matchScore: 1.0, linkNote: 'Тот же товар дороже на 200 ₽',
  },
  {
    externalProductId: 'mgn-oil-olive-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Масло оливковое extra virgin, 500 мл', brand: 'Borges', category: 'oils', barcode: null,
    unitCode: 'ml', packageQuantity: 500, packageGrams: 460, packageMl: 500,
    compositionRu: 'Масло оливковое extra virgin.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 39990, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 884, proteinG: 0.0, fatG: 100.0, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'oil_olive', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-oil-olive-500', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Масло оливковое, 500 мл', brand: '365 дней', category: 'oils', barcode: null,
    unitCode: 'ml', packageQuantity: 500, packageGrams: 460, packageMl: 500,
    compositionRu: 'Масло оливковое рафинированное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 29990, availabilityStatus: 'IN_STOCK', quantityHint: 15,
    nutrition: { kcal: 884, proteinG: 0.0, fatG: 100.0, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'oil_olive', matchScore: 1.0, linkNote: 'Дешевле на 1000 ₽ при том же объёме',
  },
  {
    externalProductId: 'mgn-tomato-paste-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Паста томатная, 500 г', brand: '365 дней', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Томаты, соль, сахар, уксус.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9490, availabilityStatus: 'IN_STOCK', quantityHint: 32,
    nutrition: { kcal: 112, proteinG: 4.8, fatG: 0.9, carbsG: 21.6, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'tomato_paste', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-mayonnaise-400', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Майонез «Провансаль» 63%, 400 г', brand: 'Махеевъ', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Масло подсолнечное, яйцо, горчица, уксус, сахар, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 20,
    nutrition: { kcal: 627, proteinG: 0.8, fatG: 63.0, carbsG: 5.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу рецептуры)' },
    allergens: ['egg', 'mustard'], ingredientCode: 'mayonnaise_provencal', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-soy-sauce-250', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Соус соевый классический, 250 мл', brand: 'Kikkoman', category: 'condiments', barcode: null,
    unitCode: 'ml', packageQuantity: 250, packageGrams: 260, packageMl: 250,
    compositionRu: 'Соя, пшеница, соль, вода.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 18990, availabilityStatus: 'IN_STOCK', quantityHint: 13,
    nutrition: { kcal: 53, proteinG: 4.8, fatG: 0.1, carbsG: 6.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['soy', 'gluten_wheat'], ingredientCode: 'soy_sauce', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-mustard-30', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Горчица столовая, 30 г', brand: '365 дней', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 30, packageGrams: 30, packageMl: null,
    compositionRu: 'Горчичный порошок, вода, соль, уксус.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 4990, availabilityStatus: 'IN_STOCK', quantityHint: 30,
    nutrition: { kcal: 164, proteinG: 7.9, fatG: 9.5, carbsG: 9.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['mustard'], ingredientCode: 'mustard_table', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-vinegar-9-250', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Уксус столовый 9%, 250 мл', brand: 'Красная цена', category: 'condiments', barcode: null,
    unitCode: 'ml', packageQuantity: 250, packageGrams: 250, packageMl: 250,
    compositionRu: 'Вода, уксусная кислота.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 4990, availabilityStatus: 'IN_STOCK', quantityHint: 22,
    nutrition: { kcal: 20, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'vinegar_table_9', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-ketchup-light-350', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Кетчуп без добавленного сахара, 350 г', brand: 'Чистая линия', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 350, packageGrams: 350, packageMl: null,
    compositionRu: 'Томаты, лук, сельдерей, соль, специи.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 16,
    nutrition: { kcal: 91, proteinG: 1.0, fatG: 0.2, carbsG: 20.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['celery'], ingredientCode: 'ketchup_light', matchScore: 1.0,
  },

  // ── Молочные продукты и яйца ──
  {
    externalProductId: 'mgn-milk-25-900', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Молоко 2.5%, 900 мл', brand: 'Вкуснотеево', category: 'dairy', barcode: null,
    unitCode: 'ml', packageQuantity: 900, packageGrams: 930, packageMl: 900,
    compositionRu: 'Молоко нормализованное пастеризованное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 34,
    nutrition: { kcal: 52, proteinG: 2.8, fatG: 2.5, carbsG: 4.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'milk_25', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-milk-25-950', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Молоко 2.5%, 950 мл', brand: '365 дней', category: 'dairy', barcode: null,
    unitCode: 'ml', packageQuantity: 950, packageGrams: 980, packageMl: 950,
    compositionRu: 'Молоко нормализованное пастеризованное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 10990, availabilityStatus: 'IN_STOCK', quantityHint: 40,
    nutrition: { kcal: 52, proteinG: 2.8, fatG: 2.5, carbsG: 4.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'milk_25', matchScore: 1.0, linkNote: 'Дешевле при большем объёме',
  },
  {
    externalProductId: 'sam-milk-25-900', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Молоко 2.5%, 900 мл', brand: 'Своё фермерское', category: 'dairy', barcode: null,
    unitCode: 'ml', packageQuantity: 900, packageGrams: 930, packageMl: 900,
    compositionRu: 'Молоко нормализованное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 14990, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 52, proteinG: 2.8, fatG: 2.5, carbsG: 4.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'milk_25', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-cottage-9-200', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Творог 9%, 200 г', brand: 'Домик в деревне', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 200, packageGrams: 200, packageMl: null,
    compositionRu: 'Творог.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 23990, availabilityStatus: 'IN_STOCK', quantityHint: 28,
    nutrition: { kcal: 163, proteinG: 16.5, fatG: 9.0, carbsG: 1.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cottage_9', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-cottage-9-200', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Творог 9%, 200 г', brand: '365 дней', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 200, packageGrams: 200, packageMl: null,
    compositionRu: 'Творог.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 19990, oldPriceKopecks: 23990, discountPercent: 17, promoNote: 'DEMO-акция сети', availabilityStatus: 'IN_STOCK', quantityHint: 25,
    nutrition: { kcal: 163, proteinG: 16.5, fatG: 9.0, carbsG: 1.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cottage_9', matchScore: 1.0, linkNote: 'Тот же товар на 400 ₽ дешевле',
  },
  {
    externalProductId: 'sam-cottage-9-200', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Творог 9%, 200 г', brand: 'Своё фермерское', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 200, packageGrams: 200, packageMl: null,
    compositionRu: 'Творог.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 25990, availabilityStatus: 'IN_STOCK', quantityHint: 10,
    nutrition: { kcal: 163, proteinG: 16.5, fatG: 9.0, carbsG: 1.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cottage_9', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-cottage-5-230', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Творог 5%, 230 г', brand: 'Простоквашино', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 230, packageGrams: 230, packageMl: null,
    compositionRu: 'Творог.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 21990, availabilityStatus: 'IN_STOCK', quantityHint: 30,
    nutrition: { kcal: 121, proteinG: 17.2, fatG: 5.0, carbsG: 1.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cottage_5', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-cottage-5-200', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Творог 5%, 200 г', brand: '365 дней', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 200, packageGrams: 200, packageMl: null,
    compositionRu: 'Творог.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 17990, availabilityStatus: 'IN_STOCK', quantityHint: 33,
    nutrition: { kcal: 121, proteinG: 17.2, fatG: 5.0, carbsG: 1.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cottage_5', matchScore: 1.0, linkNote: 'Самая выгодная цена на творог 5%',
  },
  {
    externalProductId: 'yar-cottage-fatty-250', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Творог 18% деревенский, 250 г', brand: 'Фермерский дворик', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 250, packageGrams: 250, packageMl: null,
    compositionRu: 'Творог.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 32990, availabilityStatus: 'IN_STOCK', quantityHint: 6,
    nutrition: { kcal: 232, proteinG: 16.5, fatG: 18.0, carbsG: 1.8, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cottage_fatty', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-yogurt-natural-300', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Йогурт натуральный 2% без добавок, 300 г', brand: 'Своё фермерское', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Нормализованное молоко, закваска.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 18,
    nutrition: { kcal: 60, proteinG: 4.3, fatG: 2.0, carbsG: 5.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'yogurt_natural_2', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-yogurt-natural-300', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Йогурт натуральный 2% без добавок, 300 г', brand: 'Данон', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Нормализованное молоко, закваска.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12490, availabilityStatus: 'IN_STOCK', quantityHint: 21,
    nutrition: { kcal: 60, proteinG: 4.3, fatG: 2.0, carbsG: 5.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'yogurt_natural_2', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-kefir-1-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Кефир 1%, 500 мл', brand: 'Вкуснотеево', category: 'dairy', barcode: null,
    unitCode: 'ml', packageQuantity: 500, packageGrams: 510, packageMl: 500,
    compositionRu: 'Нормализованное молоко, закваска.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11990, availabilityStatus: 'IN_STOCK', quantityHint: 27,
    nutrition: { kcal: 40, proteinG: 2.9, fatG: 1.0, carbsG: 4.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'kefir_1', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-sour-cream-15-300', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Сметана 15%, 300 г', brand: '365 дней', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Нормализованные сливки, закваска.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 24,
    nutrition: { kcal: 160, proteinG: 2.6, fatG: 15.0, carbsG: 3.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'sour_cream_15', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-cheese-russian-300', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Сыр «Российский» 50%, 300 г', brand: 'Чухломская сыроварня', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Нормализованное молоко, соль, закваска, сычужный фермент.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 29990, availabilityStatus: 'IN_STOCK', quantityHint: 19,
    nutrition: { kcal: 363, proteinG: 23.0, fatG: 29.5, carbsG: 0.3, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cheese_semihard', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-cheese-russian-300', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Сыр полутвёрдый «Российский», 300 г', brand: '365 дней', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Нормализованное молоко, соль, закваска.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 26990, availabilityStatus: 'IN_STOCK', quantityHint: 22,
    nutrition: { kcal: 363, proteinG: 23.0, fatG: 29.5, carbsG: 0.3, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cheese_semihard', matchScore: 1.0, linkNote: 'На 300 ₽ дешевле в другой сети',
  },
  {
    externalProductId: 'sam-mozzarella-250', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Моцарелла для капрезе, 250 г', brand: 'Saputo', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 250, packageGrams: 250, packageMl: null,
    compositionRu: 'Нормализованное молоко, соль, закваска.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 34990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 280, proteinG: 22.0, fatG: 22.0, carbsG: 1.5, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'mozzarella', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-butter-180', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Масло сливочное 82.5%, 180 г', brand: 'Простоквашино', category: 'dairy', barcode: null,
    unitCode: 'g', packageQuantity: 180, packageGrams: 180, packageMl: null,
    compositionRu: 'Пастеризованные сливки.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 17990, availabilityStatus: 'IN_STOCK', quantityHint: 26,
    nutrition: { kcal: 748, proteinG: 0.5, fatG: 82.5, carbsG: 0.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'butter', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-egg-c1-10', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Яйцо куриное отборное (C1), 10 шт', brand: 'Оское поле', category: 'eggs', barcode: null,
    unitCode: 'pcs', packageQuantity: 10, packageGrams: 650, packageMl: null,
    compositionRu: 'Яйцо куриное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 14990, availabilityStatus: 'IN_STOCK', quantityHint: 38,
    nutrition: { kcal: 157, proteinG: 12.7, fatG: 11.5, carbsG: 0.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['egg'], ingredientCode: 'egg_chicken', matchScore: 1.0, linkNote: 'packageGrams = масса 10 яиц С1 (~65 г/шт)',
  },
  {
    externalProductId: 'p5-egg-c1-10', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Яйцо куриное отборное (C1), 10 шт', brand: '365 дней', category: 'eggs', barcode: null,
    unitCode: 'pcs', packageQuantity: 10, packageGrams: 650, packageMl: null,
    compositionRu: 'Яйцо куриное.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 42,
    nutrition: { kcal: 157, proteinG: 12.7, fatG: 11.5, carbsG: 0.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['egg'], ingredientCode: 'egg_chicken', matchScore: 1.0, linkNote: 'Дешевле на 200 ₽',
  },

  // ── Мясо и птица ──
  {
    externalProductId: 'mgn-chicken-fillet-700', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Филе куриной грудки охлаждённое, ~700 г', brand: 'Петелинка', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Филе грудки курицы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 22990, availabilityStatus: 'IN_STOCK', quantityHint: 15,
    nutrition: { kcal: 110, proteinG: 23.6, fatG: 1.9, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'chicken_fillet', matchScore: 1.0, linkNote: '~328 ₽/кг — верхняя граница демо-диапазона',
  },
  {
    externalProductId: 'p5-chicken-fillet-600', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Филе куриной грудки охлаждённое, ~600 г', brand: '365 дней', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 600, packageGrams: 600, packageMl: null,
    compositionRu: 'Филе грудки курицы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 15990, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 110, proteinG: 23.6, fatG: 1.9, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'chicken_fillet', matchScore: 1.0, linkNote: '~267 ₽/кг — оптимизатор должен выбрать эту сеть',
  },
  {
    externalProductId: 'sam-chicken-fillet-500', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Филе куриной грудки, ~500 г', brand: 'Своё фермерское', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Филе грудки курицы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 17990, availabilityStatus: 'IN_STOCK', quantityHint: 8,
    nutrition: { kcal: 110, proteinG: 23.6, fatG: 1.9, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'chicken_fillet', matchScore: 1.0, linkNote: '~360 ₽/кг — дороже за счёт доставки в дарксторе',
  },
  {
    externalProductId: 'mgn-chicken-thigh-800', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Филе куриного бедра без кожи, ~800 г', brand: 'Петелинка', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 800, packageGrams: 800, packageMl: null,
    compositionRu: 'Филе бедра курицы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 19990, availabilityStatus: 'IN_STOCK', quantityHint: 14,
    nutrition: { kcal: 185, proteinG: 20.4, fatG: 11.3, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу)' },
    allergens: [], ingredientCode: 'chicken_thigh', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-chicken-liver-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Печень куриная охлаждённая, ~500 г', brand: 'Петелинка', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Печень куриная.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 8990, availabilityStatus: 'IN_STOCK', quantityHint: 16,
    nutrition: { kcal: 139, proteinG: 20.4, fatG: 5.7, carbsG: 1.4, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'chicken_liver', matchScore: 1.0, linkNote: 'Самый дешёвый белок в каталоге (~18 ₽/100 г)',
  },
  {
    externalProductId: 'sam-turkey-fillet-400', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Филе индейки, ~400 г', brand: 'Индилайт', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Филе индейки.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 18990, availabilityStatus: 'LOW_STOCK', quantityHint: 2,
    nutrition: { kcal: 130, proteinG: 21.6, fatG: 4.2, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'turkey_fillet', matchScore: 1.0, linkNote: 'LOW_STOCK — тест нехватки товара у оптимизатора',
  },
  {
    externalProductId: 'p5-beef-lean-600', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Говядина тушёная (задняя часть), ~600 г', brand: '365 дней', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 600, packageGrams: 600, packageMl: null,
    compositionRu: 'Говядина.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 27990, availabilityStatus: 'IN_STOCK', quantityHint: 10,
    nutrition: { kcal: 187, proteinG: 18.9, fatG: 12.4, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'beef_lean', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-pork-tenderloin-700', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Корейка свиная без жира, ~700 г', brand: 'Мираторг', category: 'meat', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Свинина (корейка).', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 24990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 190, proteinG: 21.0, fatG: 11.0, carbsG: 0.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу)' },
    allergens: [], ingredientCode: 'pork_tenderloin', matchScore: 1.0,
  },

  // ── Рыба и морепродукты ──
  {
    externalProductId: 'mgn-pollock-700', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Минтай потрошёный замороженный, ~700 г', brand: 'Красная цена', category: 'fish', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Минтай.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 18990, availabilityStatus: 'IN_STOCK', quantityHint: 18,
    nutrition: { kcal: 79, proteinG: 17.8, fatG: 1.6, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'pollock', matchScore: 1.0, linkNote: 'Самый дешёвый рыбный белок (~27 ₽/100 г)',
  },
  {
    externalProductId: 'sam-pollock-600', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Минтай замороженный, ~600 г', brand: 'Красная цена', category: 'fish', barcode: null,
    unitCode: 'g', packageQuantity: 600, packageGrams: 600, packageMl: null,
    compositionRu: 'Минтай.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 19990, availabilityStatus: 'IN_STOCK', quantityHint: 7,
    nutrition: { kcal: 79, proteinG: 17.8, fatG: 1.6, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'pollock', matchScore: 1.0, linkNote: 'Дороже на 100 ₽ при меньшем весе',
  },
  {
    externalProductId: 'p5-cod-500', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Филе трески замороженное, ~500 г', brand: '365 дней', category: 'fish', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Филе трески.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 24990, availabilityStatus: 'IN_STOCK', quantityHint: 11,
    nutrition: { kcal: 78, proteinG: 17.5, fatG: 0.7, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'cod', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-salmon-fillet-300', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Филе сёмги на охлаждении, ~300 г', brand: 'Своё фермерское', category: 'fish', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Филе сёмги (атлантический лосось).', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 49990, availabilityStatus: 'IN_STOCK', quantityHint: 6,
    nutrition: { kcal: 202, proteinG: 21.6, fatG: 12.8, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'salmon', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-salmon-fillet-300', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Филе сёмги слабосолёное, ~300 г', brand: 'Мурманский океан', category: 'fish', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Филе сёмги, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 54990, availabilityStatus: 'OUT_OF_STOCK', quantityHint: 0,
    nutrition: { kcal: 202, proteinG: 21.6, fatG: 12.8, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'salmon', matchScore: 1.0, linkNote: 'OUT_OF_STOCK — оптимизатор должен исключить позицию',
  },
  {
    externalProductId: 'p5-tuna-canned-180', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Тунец консервированный в собственном соку, 180 г', brand: '365 дней', category: 'canned', barcode: null,
    unitCode: 'g', packageQuantity: 180, packageGrams: 180, packageMl: null,
    compositionRu: 'Тунец, вода, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 14990, availabilityStatus: 'IN_STOCK', quantityHint: 23,
    nutrition: { kcal: 104, proteinG: 23.9, fatG: 0.8, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'tuna_canned', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-tuna-canned-185', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Тунец консервированный в собственном соку, 185 г', brand: 'Океан', category: 'canned', barcode: null,
    unitCode: 'g', packageQuantity: 185, packageGrams: 185, packageMl: null,
    compositionRu: 'Тунец, вода, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 17990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 104, proteinG: 23.9, fatG: 0.8, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'tuna_canned', matchScore: 1.0, linkNote: 'На 300 ₽ дороже той же позиции',
  },
  {
    externalProductId: 'sam-shrimp-300', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Креветки варёно-мороженные очищенные, ~300 г', brand: 'Своё фермерское', category: 'seafood', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Креветки, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 39990, availabilityStatus: 'IN_STOCK', quantityHint: 6,
    nutrition: { kcal: 90, proteinG: 20.6, fatG: 1.0, carbsG: 0.4, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['shellfish'], ingredientCode: 'shrimp', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-herring-400', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Сельдь слабосолёная филе, ~400 г', brand: 'Красная цена', category: 'fish', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Сельдь, соль, сахар.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 21990, availabilityStatus: 'IN_STOCK', quantityHint: 13,
    nutrition: { kcal: 185, proteinG: 19.6, fatG: 11.7, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['fish'], ingredientCode: 'herring', matchScore: 1.0,
  },

  // ── Овощи, зелень, фрукты ──
  {
    externalProductId: 'mgn-potato-2000', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Картофель мытый, ~2 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 2, packageGrams: 2000, packageMl: null,
    compositionRu: 'Картофель.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11990, availabilityStatus: 'IN_STOCK', quantityHint: 45,
    nutrition: { kcal: 82, proteinG: 2.0, fatG: 0.4, carbsG: 16.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'potato', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-potato-2000', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Картофель, ~2 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 2, packageGrams: 2000, packageMl: null,
    compositionRu: 'Картофель.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9990, availabilityStatus: 'IN_STOCK', quantityHint: 50,
    nutrition: { kcal: 82, proteinG: 2.0, fatG: 0.4, carbsG: 16.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'potato', matchScore: 1.0, linkNote: 'Дешевле на 200 ₽ за 2 кг',
  },
  {
    externalProductId: 'mgn-carrot-1000', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Морковь, ~1 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Морковь.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6990, availabilityStatus: 'IN_STOCK', quantityHint: 40,
    nutrition: { kcal: 35, proteinG: 1.3, fatG: 0.1, carbsG: 6.9, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'carrot', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-carrot-700', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Морковь, ~700 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Морковь.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6490, availabilityStatus: 'IN_STOCK', quantityHint: 16,
    nutrition: { kcal: 35, proteinG: 1.3, fatG: 0.1, carbsG: 6.9, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'carrot', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-onion-1000', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Лук репчатый, ~1 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Лук репчатый.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6490, availabilityStatus: 'IN_STOCK', quantityHint: 38,
    nutrition: { kcal: 40, proteinG: 1.4, fatG: 0.0, carbsG: 8.2, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'onion', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-onion-700', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Лук репчатый, ~700 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Лук репчатый.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 4990, availabilityStatus: 'IN_STOCK', quantityHint: 30,
    nutrition: { kcal: 40, proteinG: 1.4, fatG: 0.0, carbsG: 8.2, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'onion', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-cabbage-1200', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Капуста белокочанная, ~1.2 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 1200, packageGrams: 1200, packageMl: null,
    compositionRu: 'Капуста белокочанная.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6990, availabilityStatus: 'IN_STOCK', quantityHint: 25,
    nutrition: { kcal: 27, proteinG: 1.8, fatG: 0.1, carbsG: 5.4, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'cabbage', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-beetroot-1000', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Свёкла, ~1 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Свёкла столовая.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 7490, availabilityStatus: 'IN_STOCK', quantityHint: 22,
    nutrition: { kcal: 43, proteinG: 1.5, fatG: 0.1, carbsG: 8.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'beetroot', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-tomato-500', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Помидоры, ~500 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Помидоры.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 14,
    nutrition: { kcal: 20, proteinG: 0.9, fatG: 0.2, carbsG: 3.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'tomato', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-tomato-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Помидоры, ~500 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Помидоры.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 10990, availabilityStatus: 'IN_STOCK', quantityHint: 20,
    nutrition: { kcal: 20, proteinG: 0.9, fatG: 0.2, carbsG: 3.7, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'tomato', matchScore: 1.0, linkNote: 'Дешевле на 200 ₽',
  },
  {
    externalProductId: 'p5-cucumber-500', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Огурцы, ~500 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Огурцы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9990, availabilityStatus: 'IN_STOCK', quantityHint: 18,
    nutrition: { kcal: 15, proteinG: 0.8, fatG: 0.1, carbsG: 2.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'cucumber', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-cucumber-400', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Огурцы, ~400 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Огурцы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9490, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 15, proteinG: 0.8, fatG: 0.1, carbsG: 2.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'cucumber', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-broccoli-500', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Брокколи свежая, ~500 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Брокколи.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 16990, availabilityStatus: 'IN_STOCK', quantityHint: 10,
    nutrition: { kcal: 34, proteinG: 2.8, fatG: 0.4, carbsG: 6.6, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'broccoli', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-broccoli-frozen-400', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Брокколи замороженная, ~400 г', brand: '4 сезона', category: 'frozen', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Брокколи замороженная.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 15,
    nutrition: { kcal: 34, proteinG: 2.8, fatG: 0.4, carbsG: 6.6, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'broccoli', matchScore: 0.95, linkNote: 'Замороженная версия того же ингредиента',
  },
  {
    externalProductId: 'mgn-cauliflower-600', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Цветная капуста свежая, ~600 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 600, packageGrams: 600, packageMl: null,
    compositionRu: 'Капуста цветная.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 15990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 30, proteinG: 2.4, fatG: 0.3, carbsG: 5.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'cauliflower', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-zucchini-500', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Кабачок, ~500 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Кабачок.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11990, availabilityStatus: 'IN_STOCK', quantityHint: 11,
    nutrition: { kcal: 24, proteinG: 1.2, fatG: 0.3, carbsG: 4.6, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'zucchini', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-eggplant-500', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Баклажан, ~500 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Баклажан.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 8,
    nutrition: { kcal: 25, proteinG: 1.2, fatG: 0.2, carbsG: 4.5, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'eggplant', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-bell-pepper-400', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Перец сладкий, ~400 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Перец сладкий.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 14990, availabilityStatus: 'IN_STOCK', quantityHint: 13,
    nutrition: { kcal: 27, proteinG: 1.3, fatG: 0.3, carbsG: 5.3, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'bell_pepper', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-spinach-200', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Шпинат свежий, ~200 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 200, packageGrams: 200, packageMl: null,
    compositionRu: 'Шпинат.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 23, proteinG: 2.9, fatG: 0.4, carbsG: 2.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'spinach', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-leaf-lettuce-150', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Салат листовой (руккола/айсберг), ~150 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 150, packageGrams: 150, packageMl: null,
    compositionRu: 'Салат листовой.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9990, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 15, proteinG: 1.4, fatG: 0.2, carbsG: 2.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'leaf_lettuce', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-dill-bunch', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Укроп свежий, пучок ~30 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'bunch', packageQuantity: 1, packageGrams: 30, packageMl: null,
    compositionRu: 'Укроп.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 5990, availabilityStatus: 'IN_STOCK', quantityHint: 20,
    nutrition: { kcal: 40, proteinG: 2.5, fatG: 0.6, carbsG: 7.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'dill', matchScore: 1.0, linkNote: 'Единица bunch без массы-эквивалента в units',
  },
  {
    externalProductId: 'sam-garlic-100', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Чеснок, ~100 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 100, packageGrams: 100, packageMl: null,
    compositionRu: 'Чеснок.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 7990, availabilityStatus: 'IN_STOCK', quantityHint: 24,
    nutrition: { kcal: 149, proteinG: 6.5, fatG: 0.5, carbsG: 31.2, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'garlic', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-mushrooms-300', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Шампиньоны свежие, ~300 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Шампиньоны.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 14,
    nutrition: { kcal: 22, proteinG: 3.1, fatG: 0.3, carbsG: 3.3, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'mushrooms_champignon', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-peas-frozen-400', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Горошек зелёный замороженный, ~400 г', brand: '4 сезона', category: 'frozen', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Горошек зелёный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 16,
    nutrition: { kcal: 79, proteinG: 5.4, fatG: 0.4, carbsG: 13.6, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'peas_green', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-sauerkraut-500', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Капуста квашеная, 500 г', brand: '365 дней', category: 'canned', barcode: null,
    unitCode: 'g', packageQuantity: 500, packageGrams: 500, packageMl: null,
    compositionRu: 'Капуста квашеная, морковь, соль.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9990, availabilityStatus: 'IN_STOCK', quantityHint: 19,
    nutrition: { kcal: 19, proteinG: 1.8, fatG: 0.1, carbsG: 4.5, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'sauerkraut', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-apple-1000', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Яблоки, ~1 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Яблоки.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 20,
    nutrition: { kcal: 52, proteinG: 0.4, fatG: 0.4, carbsG: 13.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'apple', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-apple-1000', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Яблоки, ~1 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Яблоки.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11990, availabilityStatus: 'IN_STOCK', quantityHint: 32,
    nutrition: { kcal: 52, proteinG: 0.4, fatG: 0.4, carbsG: 13.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'apple', matchScore: 1.0, linkNote: 'Дешевле на 200 ₽ за кг',
  },
  {
    externalProductId: 'p5-banana-1000', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Бананы, ~1 кг', brand: null, category: 'produce', barcode: null,
    unitCode: 'kg', packageQuantity: 1, packageGrams: 1000, packageMl: null,
    compositionRu: 'Бананы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 11990, availabilityStatus: 'IN_STOCK', quantityHint: 28,
    nutrition: { kcal: 96, proteinG: 1.5, fatG: 0.1, carbsG: 21.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'banana', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-banana-700', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Бананы, ~700 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Бананы.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 9490, availabilityStatus: 'IN_STOCK', quantityHint: 13,
    nutrition: { kcal: 96, proteinG: 1.5, fatG: 0.1, carbsG: 21.8, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'banana', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-plum-700', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Слива, ~700 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Слива.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 46, proteinG: 0.8, fatG: 0.3, carbsG: 9.6, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'plum', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-pear-700', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-001',
    titleRu: 'Груша, ~700 г', brand: null, category: 'produce', barcode: null,
    unitCode: 'g', packageQuantity: 700, packageGrams: 700, packageMl: null,
    compositionRu: 'Груша.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 14990, availabilityStatus: 'IN_STOCK', quantityHint: 10,
    nutrition: { kcal: 57, proteinG: 0.4, fatG: 0.1, carbsG: 14.9, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (справочник состава)' },
    allergens: [], ingredientCode: 'pear', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-raisins-300', retailerCode: 'magnit', storeExternalId: 'mgn-msk-001',
    titleRu: 'Изюм светлый, 300 г', brand: 'ГранМал', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 300, packageGrams: 300, packageMl: null,
    compositionRu: 'Изюм, растительное масло.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 13990, availabilityStatus: 'IN_STOCK', quantityHint: 21,
    nutrition: { kcal: 264, proteinG: 2.9, fatG: 0.6, carbsG: 66.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['sulphites'], ingredientCode: 'raisins', matchScore: 1.0,
  },
  {
    externalProductId: 'mgn-honey-400', retailerCode: 'magnit', storeExternalId: 'mgn-msk-002',
    titleRu: 'Мёд цветочный, 400 г', brand: 'Медовик', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 400, packageGrams: 400, packageMl: null,
    compositionRu: 'Мёд натуральный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 39990, availabilityStatus: 'IN_STOCK', quantityHint: 12,
    nutrition: { kcal: 329, proteinG: 0.8, fatG: 0.0, carbsG: 81.5, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'honey', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-cocoa-100', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Какао-порошок, 100 г', brand: 'Нестле', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 100, packageGrams: 100, packageMl: null,
    compositionRu: 'Какао-порошок.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 14990, availabilityStatus: 'IN_STOCK', quantityHint: 9,
    nutrition: { kcal: 374, proteinG: 24.3, fatG: 15.0, carbsG: 26.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: ['milk_lactose'], ingredientCode: 'cocoa_powder', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-gelatin-20', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Желатин пищевой, 20 г', brand: 'Dr. Oetker', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 20, packageGrams: 20, packageMl: null,
    compositionRu: 'Желатин пищевой.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 6990, availabilityStatus: 'IN_STOCK', quantityHint: 18,
    nutrition: { kcal: 354, proteinG: 87.0, fatG: 0.0, carbsG: 0.6, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'gelatin', matchScore: 1.0,
  },
  {
    externalProductId: 'p5-baking-powder-20', retailerCode: 'pyaterochka', storeExternalId: 'p5-msk-002',
    titleRu: 'Разрыхлитель теста, 20 г', brand: '365 дней', category: 'grocery', barcode: null,
    unitCode: 'g', packageQuantity: 20, packageGrams: 20, packageMl: null,
    compositionRu: 'Сода пищевая, кислота, крахмал.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 3990, availabilityStatus: 'IN_STOCK', quantityHint: 26,
    nutrition: { kcal: 0, proteinG: 0.0, fatG: 0.0, carbsG: 0.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'baking_powder', matchScore: 1.0,
  },
  {
    externalProductId: 'sam-black-pepper-30', retailerCode: 'samokat', storeExternalId: 'sam-msk-001',
    titleRu: 'Перец чёрный молотый, 30 г', brand: 'Kotanyi', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 30, packageGrams: 30, packageMl: null,
    compositionRu: 'Перец чёрный молотый.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 8990, availabilityStatus: 'IN_STOCK', quantityHint: 20,
    nutrition: { kcal: 251, proteinG: 10.4, fatG: 3.3, carbsG: 64.0, confidence: 'EXACT', sourceName: 'DEMO-каталог NutriWeek (этикетка типовая)' },
    allergens: [], ingredientCode: 'black_pepper', matchScore: 1.0,
  },
  {
    externalProductId: 'yar-herb-mix-40', retailerCode: 'yarche', storeExternalId: 'yar-msk-001',
    titleRu: 'Смесь сухих трав (базилик, орегано), 40 г', brand: 'Kotanyi', category: 'condiments', barcode: null,
    unitCode: 'g', packageQuantity: 40, packageGrams: 40, packageMl: null,
    compositionRu: 'Базилик сушёный, орегано сушёный.', compositionKnown: true, nutritionKnown: true, allergensKnown: true,
    priceKopecks: 12990, availabilityStatus: 'IN_STOCK', quantityHint: 8,
    nutrition: { kcal: 260, proteinG: 9.0, fatG: 4.0, carbsG: 60.0, confidence: 'ESTIMATED', sourceName: 'DEMO-каталог NutriWeek (расчёт по составу смеси)' },
    allergens: [], ingredientCode: 'dried_herb_mix', matchScore: 1.0,
  },
];
