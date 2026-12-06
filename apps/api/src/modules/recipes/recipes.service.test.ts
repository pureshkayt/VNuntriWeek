import { describe, expect, it } from 'vitest';

import type { IngredientView, RecipeView, UnitView, UserContext } from '@nutriweek/domain';
import { recipeSearchSchema } from '@nutriweek/shared';
import type { RecipeSearchInput } from '@nutriweek/shared';

import type { AuditEntry } from '../../common/audit/audit.service.js';
import type { AuditPort } from '../../common/audit/audit.port.js';
import { AppError } from '../../common/errors/app-error.js';
import type { CatalogRepositoryPort, UserContextPort } from '../catalog/catalog.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { RecipesDbPort } from './recipes.service.js';
import { RecipesService } from './recipes.service.js';

/**
 * Unit-тесты RecipesService: без Nest-приложения и без БД.
 * Фейки подставляются через порты конструктора (RecipesDbPort, CatalogService поверх
 * фейкового CatalogRepositoryPort, UserContextPort). КБЖУ в ответах считаются доменом
 * из фикстуры ингредиентов — «примерных» чисел в тесте нет.
 */

const USER_ID = '11111111-1111-4111-8111-111111111111';
const MILK_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const FLOUR_ID = 'aaaaaaaa-0000-4000-8000-000000000002';
const SPICE_ID = 'aaaaaaaa-0000-4000-8000-000000000003';

const PANCAKE_ID = 'bbbbbbbb-0000-4000-8000-000000000001';
const SOUP_ID = 'bbbbbbbb-0000-4000-8000-000000000002';

/** Слаг неопубликованного рецепта: в библиотеке его нет, в Prisma-фикстуре — есть. */
const UNPUBLISHED_SLUG = 'bezdushny-recept';
const UNPUBLISHED_SLUGS = new Set([UNPUBLISHED_SLUG]);

const GRAM: UnitView = { id: 'unit-g', code: 'г', nameRu: 'грамм', kind: 'MASS', gramsEquivalent: 1, mlEquivalent: null };
const ML: UnitView = { id: 'unit-ml', code: 'мл', nameRu: 'миллилитр', kind: 'VOLUME', gramsEquivalent: null, mlEquivalent: 1 };
const PINCH: UnitView = { id: 'unit-pinch', code: 'щепотка', nameRu: 'щепотка', kind: 'OTHER', gramsEquivalent: null, mlEquivalent: null };

function ingredient(overrides: Partial<IngredientView>): IngredientView {
  return {
    id: MILK_ID,
    code: 'milk',
    nameRu: 'Молоко',
    category: 'Молочные продукты',
    storageClass: 'DAIRY',
    defaultUnitId: ML.id,
    unitMassGrams: null,
    nutritionKnown: true,
    compositionKnown: true,
    nutrition: { perBase: 100, kcal: 60, proteinG: 3, fatG: 3.2, carbsG: 4.7, fiberG: null, sugarG: null, saturatedFatG: null, saltG: null, confidence: 'EXACT', sourceName: 'Справочник' },
    allergenCodes: ['lactose'],
    traceAllergenCodes: [],
    ...overrides,
  };
}

function recipe(overrides: Partial<RecipeView>): RecipeView {
  return {
    id: PANCAKE_ID,
    slug: 'blini-na-moloke',
    titleRu: 'Блины на молоке',
    descriptionRu: 'Тонкие блины на молоке',
    category: 'BREAKFAST',
    cuisine: 'HOME',
    servingsDefault: 4,
    cookMinutes: 20,
    prepMinutes: 15,
    difficulty: 'EASY',
    isVegetarian: true,
    isVegan: false,
    nutritionKnown: false,
    imageKey: null,
    tags: ['завтрак', 'блины'],
    equipmentCodes: ['PAN'],
    ingredients: [
      { id: 'ri-1', recipeId: PANCAKE_ID, ingredientId: MILK_ID, unitId: ML.id, quantity: 500, position: 1, isOptional: false, isMain: true, note: null, substituteGroup: null },
      { id: 'ri-2', recipeId: PANCAKE_ID, ingredientId: FLOUR_ID, unitId: GRAM.id, quantity: 200, position: 2, isOptional: false, isMain: true, note: null, substituteGroup: null },
    ],
    steps: [{ position: 1, textRu: 'Смешать молоко и муку', minutes: 10 }],
    ...overrides,
  };
}

const PANCAKE = recipe({});

/** Веганский суп: КБЖУ части ингредиентов нет, массы — тоже (щепотка без перевода). */
const SOUP = recipe({
  id: SOUP_ID,
  slug: 'ovoshchnoy-sup',
  titleRu: 'Овощной суп',
  descriptionRu: 'Лёгкий овощной суп',
  category: 'SOUP',
  cuisine: 'EVERYDAY',
  tags: ['обед'],
  equipmentCodes: [],
  isVegetarian: true,
  isVegan: true,
  ingredients: [
    { id: 'ri-3', recipeId: SOUP_ID, ingredientId: SPICE_ID, unitId: PINCH.id, quantity: 1, position: 1, isOptional: true, isMain: false, note: null, substituteGroup: null },
  ],
  steps: [{ position: 1, textRu: 'Варить 20 минут', minutes: 20 }],
});

/**
 * Суп с частью неподтверждённой массы: 150 г сухого бульона без КБЖУ + щепотка специи.
 * unknownShare = 150/151 — доля массы, по которой ценность не считалась.
 */
const PARTIAL_SOUP = recipe({
  id: 'bbbbbbbb-0000-4000-8000-000000000003',
  slug: 'sup-s-chastichnoy-massoy',
  titleRu: 'Суп с частично неизвестной массой',
  descriptionRu: 'Суп, где часть массы ингредиентов не подтверждена',
  category: 'SOUP',
  cuisine: 'EVERYDAY',
  tags: ['обед'],
  equipmentCodes: [],
  isVegetarian: true,
  isVegan: true,
  ingredients: [
    { id: 'ri-4', recipeId: 'bbbbbbbb-0000-4000-8000-000000000003', ingredientId: 'aaaaaaaa-0000-4000-8000-000000000004', unitId: GRAM.id, quantity: 150, position: 1, isOptional: false, isMain: true, note: null, substituteGroup: null },
    { id: 'ri-5', recipeId: 'bbbbbbbb-0000-4000-8000-000000000003', ingredientId: SPICE_ID, unitId: PINCH.id, quantity: 1, position: 2, isOptional: true, isMain: false, note: null, substituteGroup: null },
  ],
  steps: [{ position: 1, textRu: 'Варить 15 минут', minutes: 15 }],
});

/** Черновик в библиотеке: nutritionKnown=false → exact=false даже с полным расчётом КБЖУ. */
const DRAFT = recipe({
  id: 'bbbbbbbb-0000-4000-8000-000000000005',
  slug: 'chernovik-recepta',
  titleRu: 'Черновик рецепта',
  descriptionRu: 'Ценность блюда ещё не подтверждена редактором',
  tags: [],
  nutritionKnown: false,
});

const MILK = ingredient({});
const FLOUR = ingredient({
  id: FLOUR_ID,
  code: 'flour',
  nameRu: 'Мука пшеничная',
  category: 'Бакалея',
  storageClass: 'DRY_GOODS',
  defaultUnitId: GRAM.id,
  nutrition: { perBase: 100, kcal: 340, proteinG: 10, fatG: 1, carbsG: 70, fiberG: null, sugarG: null, saturatedFatG: null, saltG: null, confidence: 'EXACT', sourceName: 'Справочник' },
  allergenCodes: ['gluten'],
});
/** Нет КБЖУ и нет подтверждённого состава — источник честных пометок nutritionExact=false. */
const SPICE = ingredient({
  id: SPICE_ID,
  code: 'spice-unknown',
  nameRu: 'Специя без данных',
  category: 'Пряности',
  storageClass: 'CONDIMENTS',
  defaultUnitId: PINCH.id,
  nutritionKnown: false,
  compositionKnown: false,
  nutrition: null,
  allergenCodes: [],
});
/** Порошок бульона: единица переводится в граммы, но КБЖУ нет — unknownShare растёт. */
const BROTH_POWDER = ingredient({
  id: 'aaaaaaaa-0000-4000-8000-000000000004',
  code: 'broth-powder',
  nameRu: 'Сухой бульон без данных',
  category: 'Пряности',
  storageClass: 'CONDIMENTS',
  defaultUnitId: GRAM.id,
  nutritionKnown: false,
  compositionKnown: false,
  nutrition: null,
  allergenCodes: [],
});

function userContext(overrides: Partial<UserContext>): UserContext {
  return {
    userId: USER_ID,
    allergens: [],
    restrictionCodes: [],
    personalExclusions: [],
    favouriteIngredientIds: [],
    dislikedIngredientIds: [],
    dislikedCategories: [],
    excludedRecipeIds: [],
    favouriteRecipeIds: [],
    goals: ['BALANCED'],
    cuisines: ['HOME', 'EVERYDAY'],
    spiceLevel: 2,
    varietyLevel: 3,
    maxCookMinutesPerMeal: 90,
    maxCookMinutesPerDay: 180,
    complexityAllowance: ['EASY', 'MEDIUM', 'HARD'],
    maxRepeatSameRecipePerWeek: 2,
    householdSize: 2,
    mealsPerDay: 3,
    useBreakfast: true,
    useLunch: true,
    useDinner: true,
    useSnacks: false,
    batchCooking: false,
    weeklyBudgetKopecks: 50_000,
    budgetPerPerson: false,
    allowMultiStore: true,
    includeDeliveryInBudget: false,
    preferredRetailerCodes: ['lenta'],
    retailerCodes: ['lenta'],
    equipmentCodes: [],
    pantry: [],
    profile: {
      birthDate: new Date('1990-01-01'),
      ageYears: 35,
      sex: 'FEMALE',
      heightCm: 170,
      weightKg: 65,
      activityLevel: 'MODERATE',
      jobActivity: 'MIXED',
      trainingPerWeek: 2,
      trainingIntensity: 'MODERATE',
      isPregnantOrLactating: false,
      hasChronicDisease: false,
      hasEatingDisorderHistory: false,
    },
    ...overrides,
  };
}

class FakeAudit implements AuditPort {
  readonly entries: AuditEntry[] = [];
  async record(entry: AuditEntry): Promise<void> {
    this.entries.push(entry);
  }
}

class FakeDb implements RecipesDbPort {
  /** Slug → id неопубликованных рецептов: их нет в библиотеке, но есть в таблице. */
  readonly unpublishedSlugs = new Map<string, string>([[UNPUBLISHED_SLUG, 'bbbbbbbb-0000-4000-8000-000000000003']]);
  favourites: { userId: string; recipeId: string }[] = [];
  exclusions: { userId: string; recipeId: string; reason: string | null }[] = [];

  /** Опубликованные slug → id: их отдаёт и библиотека рецептов, и таблица. */
  constructor(private readonly publishedSlugs: Map<string, string>) {}

  recipe = {
    findFirst: async (args: { where: { slug: string; isPublished: boolean }; select: { id: true } }) => {
      if (!args.where.isPublished) return null;
      const id = this.publishedSlugs.get(args.where.slug);
      if (id) return { id };
      // Неопубликованный рецепт не отдаётся по published-запросу.
      return null;
    },
  };

  /** Профиль в этих тестах заполнен: персональная оценка блюд включена. */
  userProfile = {
    findUnique: async (_args: { where: { userId: string }; select: { id: true } }) => ({ id: 'profile-1' }),
  };

  recipeFavourite = {
    findMany: async (args: { where: { userId: string }; select: { recipeId: true } }) =>
      this.favourites.filter((f) => f.userId === args.where.userId).map((f) => ({ recipeId: f.recipeId })),
    findUnique: async (args: { where: { userId_recipeId: { userId: string; recipeId: string } } }) =>
      this.favourites.find(
        (f) => f.userId === args.where.userId_recipeId.userId && f.recipeId === args.where.userId_recipeId.recipeId,
      ) ?? null,
    create: async (args: { data: { userId: string; recipeId: string } }) => {
      this.favourites.push(args.data);
      return args.data;
    },
    deleteMany: async (args: { where: { userId: string; recipeId: string } }) => {
      const before = this.favourites.length;
      this.favourites = this.favourites.filter(
        (f) => !(f.userId === args.where.userId && f.recipeId === args.where.recipeId),
      );
      return { count: before - this.favourites.length };
    },
  };

  recipeExclusion = {
    findMany: async (args: { where: { userId: string }; select: { recipeId: true } }) =>
      this.exclusions.filter((e) => e.userId === args.where.userId).map((e) => ({ recipeId: e.recipeId })),
    findUnique: async (args: { where: { userId_recipeId: { userId: string; recipeId: string } } }) =>
      this.exclusions.find(
        (e) => e.userId === args.where.userId_recipeId.userId && e.recipeId === args.where.userId_recipeId.recipeId,
      ) ?? null,
    upsert: async (args: {
      where: { userId_recipeId: { userId: string; recipeId: string } };
      create: { userId: string; recipeId: string; reason: string | null };
      update: { reason: string | null };
    }) => {
      const existing = this.exclusions.find(
        (e) => e.userId === args.where.userId_recipeId.userId && e.recipeId === args.where.userId_recipeId.recipeId,
      );
      if (existing) existing.reason = args.update.reason;
      else this.exclusions.push(args.create);
      return args.create;
    },
    deleteMany: async (args: { where: { userId: string; recipeId: string } }) => {
      const before = this.exclusions.length;
      this.exclusions = this.exclusions.filter(
        (e) => !(e.userId === args.where.userId && e.recipeId === args.where.recipeId),
      );
      return { count: before - this.exclusions.length };
    },
  };

  recipeSubstitution = {
    findMany: async () => [
      { id: 'sub-1', recipeIngredientId: 'ri-2', ratioToGrams: 0.9, note: '1:1 по массе', ingredient: { id: FLOUR_ID, code: 'flour', nameRu: 'Мука пшеничная' } },
      { id: 'sub-2', recipeIngredientId: 'ri-2', ratioToGrams: null, note: null, ingredient: { id: SPICE_ID, code: 'spice-unknown', nameRu: 'Специя без данных' } },
    ],
  };
}

class FakeRepository implements CatalogRepositoryPort {
  constructor(
    private readonly recipes: RecipeView[] = [PANCAKE, SOUP, PARTIAL_SOUP, DRAFT],
    private readonly ingredients: IngredientView[] = [MILK, FLOUR, SPICE, BROTH_POWDER],
  ) {}

  async loadUnits(): Promise<Map<string, UnitView>> {
    return new Map([GRAM, ML, PINCH].map((u) => [u.id, u]));
  }
  async loadIngredients(ingredientIds?: string[]): Promise<Map<string, IngredientView>> {
    const list = ingredientIds ? this.ingredients.filter((i) => ingredientIds.includes(i.id)) : this.ingredients;
    return new Map(list.map((i) => [i.id, i]));
  }
  async loadRecipes(options: { ids?: string[]; publishedOnly?: boolean } = {}): Promise<RecipeView[]> {
    let list = this.recipes;
    if (options.ids) list = list.filter((r) => options.ids?.includes(r.id));
    // В фейковой библиотеке все рецепты опубликованы, кроме тех, чей slug помечен как черновик.
    if (options.publishedOnly) list = list.filter((r) => !UNPUBLISHED_SLUGS.has(r.slug));
    return list;
  }
  async listRetailers(): Promise<never[]> {
    return [];
  }
  async listStores(): Promise<never[]> {
    return [];
  }
  async searchProducts(): Promise<never[]> {
    return [];
  }
  async productById(): Promise<null> {
    return null;
  }
}

class FakeUserContext implements UserContextPort {
  readonly builds: string[] = [];
  constructor(private readonly context: UserContext) {}
  build(userId: string): Promise<UserContext> {
    this.builds.push(userId);
    return Promise.resolve(this.context);
  }
  retailerCodesFor(): Promise<string[]> {
    return Promise.resolve(['lenta']);
  }
}

function searchInput(overrides: Partial<RecipeSearchInput>): RecipeSearchInput {
  return recipeSearchSchema.parse(overrides);
}

function build(options: { user?: UserContext; recipes?: RecipeView[] } = {}): {
  service: RecipesService;
  db: FakeDb;
  audit: FakeAudit;
  userContext: FakeUserContext;
} {
  const recipes = options.recipes ?? [PANCAKE, SOUP, PARTIAL_SOUP, DRAFT];
  const db = new FakeDb(new Map(recipes.map((r) => [r.slug, r.id])));
  const audit = new FakeAudit();
  const catalog = new CatalogService(
    {} as never,
    new FakeRepository(recipes),
    new FakeUserContext(userContext({})),
    audit,
  );
  const userContextFake = new FakeUserContext(options.user ?? userContext({}));
  const service = new RecipesService(db, catalog, userContextFake, audit);
  return { service, db, audit, userContext: userContextFake };
}

describe('RecipesService: поиск', () => {
  it('фильтрует по категории и возвращает total/limit/offset', async () => {
    const { service } = build();
    const result = await service.search(searchInput({ category: 'SOUP' }), null);

    expect(result.total).toBe(2);
    expect(result.items.map((i) => i.slug)).toEqual(['ovoshchnoy-sup', 'sup-s-chastichnoy-massoy']);
    expect(result.limit).toBe(24);
    expect(result.offset).toBe(0);
  });

  it('фильтрует по тегам, сложности и веганности', async () => {
    const { service } = build();
    const byTag = await service.search(searchInput({ tags: ['завтрак'] }), null);
    const veganOnly = await service.search(searchInput({ veganOnly: true }), null);
    const hard = await service.search(searchInput({ difficulties: ['HARD'] }), null);

    expect(byTag.items.map((i) => i.slug)).toEqual(['blini-na-moloke']);
    expect(veganOnly.items.map((i) => i.slug).sort()).toEqual([
      'ovoshchnoy-sup',
      'sup-s-chastichnoy-massoy',
    ]);
    expect(hard.total).toBe(0);
  });

  it('анониму персональная безопасность не вычисляется', async () => {
    const { service, userContext: ctx } = build();
    const result = await service.search(searchInput({}), null);

    expect(result.items.every((i) => i.safeForUser === null && i.unsafeReasons.length === 0)).toBe(true);
    expect(ctx.builds).toEqual([]);
  });

  it('при аллергии unsafeReasons объясняет отказ блюда', async () => {
    const { service } = build({ user: userContext({ allergens: [{ allergenId: 'al-1', code: 'lactose', nameRu: 'Лактоза', severity: 'SEVERE' }] }) });
    const result = await service.search(searchInput({}), USER_ID);

    const pancake = result.items.find((i) => i.slug === 'blini-na-moloke');
    const soup = result.items.find((i) => i.slug === 'ovoshchnoy-sup');

    expect(pancake?.safeForUser).toBe(false);
    expect(pancake?.unsafeReasons).toEqual(['Содержит запрещённый компонент: lactose']);
    // Рецепт без подтверждённого состава при аллергии тоже отсекается — это правило безопасности.
    expect(soup?.safeForUser).toBe(false);
    expect(soup?.unsafeReasons[0]).toContain('Состав части ингредиентов не подтверждён');
  });

  it('безопасное блюдо проходит фильтр', async () => {
    const { service } = build({ user: userContext({ restrictionCodes: ['VEGAN'] }) });
    const result = await service.search(searchInput({}), USER_ID);

    const soup = result.items.find((i) => i.slug === 'ovoshchnoy-sup');
    expect(soup?.safeForUser).toBe(true);
    expect(soup?.unsafeReasons).toEqual([]);
  });
});

describe('RecipesService: честное питание', () => {
  it('nutritionExact=false и unknownShare>0, когда у ингредиента нет КБЖУ', async () => {
    const { service } = build();
    // 150 г сухого бульона без КБЖУ + щепотка специи (масса не переводится в граммы).
    const item = await service.detail('sup-s-chastichnoy-massoy', null);

    expect(item.nutritionExact).toBe(false);
    // Доля массы, по которой ценность не считалась: 150 г без КБЖУ из 150 переводимых.
    // Щепотка без перевода в граммы в unknownShare не входит — у неё нет массы.
    expect(item.unknownShare).toBe(1);
    // Ничего не выдумываем: без данных КБЖУ значения нулевые.
    expect(item.nutritionPerServing).toEqual({ kcal: 0, proteinG: 0, fatG: 0, carbsG: 0 });
  });

  it('exact=false и при неизвестной массе, и при неподтверждённости ценности рецепта', async () => {
    const { service } = build();
    // Черновик с полным расчётом КБЖУ: exact всё равно false — ценность блюда не подтверждена.
    const draft = await service.detail('chernovik-recepta', null);
    expect(draft.nutritionExact).toBe(false);
    expect(draft.unknownShare).toBe(0);
    // Но посчитанное значение остаётся: 500 мл молока + 200 г муки на 4 порции.
    expect(draft.nutritionPerServing.kcal).toBe(Math.round((500 * 0.6 + 200 * 3.4) / 4));

    // Единственный ингредиент нельзя перевести в граммы → exact=false, unknownShare=0 (массы нет).
    const soup = await service.detail(SOUP_ID, null);
    expect(soup.nutritionExact).toBe(false);
    expect(soup.unknownShare).toBe(0);
  });

  it('КБЖУ считаются из подтверждённых данных ингредиентов', async () => {
    const { service } = build();
    // У блинов nutritionKnown=false (ценность блюда редактором не подтверждена) → exact=false.
    const item = await service.detail(PANCAKE_ID, null);

    expect(item.nutritionExact).toBe(false);
    expect(item.unknownShare).toBe(0);
    // 500 мл молока (60 ккал/100) + 200 г муки (340 ккал/100) на 4 порции.
    expect(item.nutritionPerServing.kcal).toBe(Math.round((500 * 0.6 + 200 * 3.4) / 4));
    expect(item.ingredients.map((i) => i.nameRu)).toEqual(['Молоко', 'Мука пшеничная']);
    expect(item.ingredients[1]?.unit).toBe('грамм');
  });

  it('перевод мл в граммы без плотности остаётся оценкой даже у подтверждённого блюда', async () => {
    const confirmed = recipe({ id: PANCAKE_ID, slug: 'blini-podtverzhdeny', nutritionKnown: true });
    const { service } = build({ recipes: [confirmed] });

    const result = await service.detail(PANCAKE_ID, null);

    expect(result.nutritionExact).toBe(false);
    expect(result.unknownShare).toBe(0);
    expect(result.nutritionPerServing.kcal).toBe(Math.round((500 * 0.6 + 200 * 3.4) / 4));
  });

  it('в строке поиска те же признаки точности, что и в карточке', async () => {
    const { service } = build();
    const result = await service.search(searchInput({ q: 'суп с частично' }), null);

    expect(result.total).toBe(1);
    expect(result.items[0]?.nutritionExact).toBe(false);
    // Все переводимые граммы этого блюда — без КБЖУ, поэтому доля неизвестной массы = 1.
    expect(result.items[0]?.unknownShare).toBe(1);

    const detail = await service.detail('sup-s-chastichnoy-massoy', null);
    expect(detail.nutritionExact).toBe(result.items[0]?.nutritionExact);
    expect(detail.unknownShare).toBe(result.items[0]?.unknownShare);
  });
});

describe('RecipesService: карточка и замены', () => {
  it('аноним получает safety.requiresAuth=true', async () => {
    const { service } = build();
    const item = await service.detail('blini-na-moloke', null);

    expect(item.safety).toEqual({ safeForUser: null, unsafeReasons: [], requiresAuth: true });
  });

  it('карточка по slug и по uuid даёт один и тот же рецепт', async () => {
    const { service } = build();
    const bySlug = await service.detail('blini-na-moloke', null);
    const byId = await service.detail(PANCAKE_ID, null);

    expect(bySlug.id).toBe(PANCAKE_ID);
    expect(byId.slug).toBe('blini-na-moloke');
    expect(byId.steps).toEqual([{ position: 1, textRu: 'Смешать молоко и муку', minutes: 10 }]);
    expect(byId.equipmentCodes).toEqual(['PAN']);
  });

  it('неизвестный slug или id → 404', async () => {
    const { service } = build();
    await expect(service.detail('net-takogo-recepta', null)).rejects.toBeInstanceOf(AppError);
    await expect(service.detail('cccccccc-0000-4000-8000-000000000009', null)).rejects.toMatchObject({
      status: 404,
      userMessage: 'Рецепт не найден или ещё не опубликован',
    });
  });

  it('slug существует в таблице, но рецепт не опубликован → 404', async () => {
    const { service } = build();
    await expect(service.detail(UNPUBLISHED_SLUG, null)).rejects.toMatchObject({ status: 404 });
  });

  it('замены группируются по позиции рецепта, без замен — пустой массив', async () => {
    const { service } = build();
    const result = await service.substitutions('blini-na-moloke');

    expect(result.slug).toBe('blini-na-moloke');
    expect(result.items).toHaveLength(2);

    const flourLine = result.items.find((i) => i.ingredientId === FLOUR_ID);
    expect(flourLine?.substitutes.map((s) => s.ingredientCode)).toEqual(['flour', 'spice-unknown']);
    expect(flourLine?.substitutes[0]?.ratioToGrams).toBe(0.9);

    const milkLine = result.items.find((i) => i.ingredientId === MILK_ID);
    expect(milkLine?.substitutes).toEqual([]);
  });
});

describe('RecipesService: избранное и исключения', () => {
  it('избранное идемпотентно и пишется в аудит', async () => {
    const { service, db, audit } = build();

    await expect(service.addFavourite(USER_ID, 'blini-na-moloke')).resolves.toEqual({ favourite: true });
    await expect(service.addFavourite(USER_ID, PANCAKE_ID)).resolves.toEqual({ favourite: true });

    expect(db.favourites).toHaveLength(1);
    expect(audit.entries.map((e) => e.action)).toEqual(['recipe.favourite.add']);
  });

  it('избранные блюда возвращаются с safeForUser и isExcluded', async () => {
    const { service, db } = build({ user: userContext({ allergens: [{ allergenId: 'al-1', code: 'lactose', nameRu: 'Лактоза', severity: 'MILD' }] }) });
    db.favourites.push({ userId: USER_ID, recipeId: PANCAKE_ID }, { userId: USER_ID, recipeId: SOUP_ID });
    db.exclusions.push({ userId: USER_ID, recipeId: SOUP_ID, reason: 'не люблю супы' });

    const items = await service.favourites(USER_ID);

    expect(items.map((i) => i.slug).sort()).toEqual(['blini-na-moloke', 'ovoshchnoy-sup']);
    expect(items.every((i) => i.isFavourite)).toBe(true);

    const pancake = items.find((i) => i.slug === 'blini-na-moloke');
    expect(pancake?.safeForUser).toBe(false);
    expect(pancake?.unsafeReasons[0]).toContain('lactose');

    const soup = items.find((i) => i.slug === 'ovoshchnoy-sup');
    expect(soup?.isExcluded).toBe(true);
  });

  it('пустое избранное → пустой список без загрузки рецептов', async () => {
    const { service } = build();
    expect(await service.favourites(USER_ID)).toEqual([]);
  });

  it('удаление несуществующего избранного идемпотентно и без записи в аудит', async () => {
    const { service, audit } = build();
    await expect(service.removeFavourite(USER_ID, 'blini-na-moloke')).resolves.toEqual({ favourite: false });
    expect(audit.entries).toEqual([]);
  });

  it('исключение с причиной сохраняется, повторное — обновляет причину', async () => {
    const { service, db } = build();

    await expect(service.exclude(USER_ID, 'blini-na-moloke', 'аллергия на глютен')).resolves.toEqual({ excluded: true });
    await expect(service.exclude(USER_ID, 'blini-na-moloke', null)).resolves.toEqual({ excluded: true });

    expect(db.exclusions).toEqual([{ userId: USER_ID, recipeId: PANCAKE_ID, reason: null }]);
  });

  it('снятие исключения идемпотентно', async () => {
    const { service, db, audit } = build();
    db.exclusions.push({ userId: USER_ID, recipeId: SOUP_ID, reason: 'нельзя' });

    await expect(service.removeExclude(USER_ID, SOUP_ID)).resolves.toEqual({ excluded: false });
    await expect(service.removeExclude(USER_ID, SOUP_ID)).resolves.toEqual({ excluded: false });

    expect(db.exclusions).toEqual([]);
    expect(audit.entries.map((e) => e.action)).toEqual(['recipe.exclude.remove']);
  });
});
