import { Inject, Injectable } from '@nestjs/common';
import medline from './medline-facts.json' with { type: 'json' };
import { computeRecipeNutrition, filterRecipes } from '@nutriweek/domain';
import type { IngredientView, Lookups, RecipeIngredientView, RecipeView, UnitView, UserContext } from '@nutriweek/domain';
import type { RecipeSearchInput } from '@nutriweek/shared';

import { PRISMA_TOKEN } from '../../common/db/prisma.service.js';
import { AUDIT_SERVICE_TOKEN } from '../../common/audit/audit.service.js';
import type { AuditPort } from '../../common/audit/audit.port.js';
import { num } from '../../common/mapping/numeric.js';
import { notFound } from '../../common/errors/app-error.js';
import { CATALOG_SERVICE_TOKEN } from '../catalog/catalog.service.js';
import type { CatalogService } from '../catalog/catalog.service.js';
import { USER_CONTEXT_SERVICE_TOKEN } from '../users/user-context.service.js';
import type { UserContextPort } from '../catalog/catalog.service.js';
import type {
  FavouriteRecipeDto,
  RecipeDetailDto,
  RecipeIngredientDto,
  RecipeListItemDto,
  RecipeSearchResultDto,
  RecipeSafetyDto,
  RecipeSubstituteDto,
  RecipeSubstitutionsDto,
} from './recipes.types.js';

export const RECIPES_SERVICE_TOKEN = 'RECIPES_SERVICE';

/** Строка рецепта вместе с признаками безопасности и справочниками для расчёта КБЖУ. */
interface RecipeRow {
  view: RecipeView;
  safeForUser: boolean | null;
  unsafeReasons: string[];
  lookups: Lookups;
}

/** Контракт Prisma, нужный модулю рецептов (идемпотентные избранное/исключение). */
export interface RecipesDbPort {
  recipe: {
    findFirst(args: { where: { slug: string; isPublished: boolean }; select: { id: true } }): Promise<{ id: string } | null>;
  };
  userProfile: {
    findUnique(args: { where: { userId: string }; select: { id: true } }): Promise<{ id: string } | null>;
  };
  recipeFavourite: {
    findMany(args: { where: { userId: string }; select: { recipeId: true } }): Promise<{ recipeId: string }[]>;
    findUnique(args: { where: { userId_recipeId: { userId: string; recipeId: string } } }): Promise<{ userId: string; recipeId: string } | null>;
    create(args: { data: { userId: string; recipeId: string } }): Promise<unknown>;
    deleteMany(args: { where: { userId: string; recipeId: string } }): Promise<unknown>;
  };
  recipeExclusion: {
    findMany(args: { where: { userId: string }; select: { recipeId: true } }): Promise<{ recipeId: string }[]>;
    findUnique(args: { where: { userId_recipeId: { userId: string; recipeId: string } } }): Promise<{ userId: string; recipeId: string; reason: string | null } | null>;
    upsert(args: {
      where: { userId_recipeId: { userId: string; recipeId: string } };
      create: { userId: string; recipeId: string; reason: string | null };
      update: { reason: string | null };
    }): Promise<unknown>;
    deleteMany(args: { where: { userId: string; recipeId: string } }): Promise<unknown>;
  };
  recipeSubstitution: {
    findMany(args: {
      where: { recipeIngredient: { recipeId: string } };
      include: { ingredient: { select: { id: true, code: true, nameRu: true } } };
      orderBy: { recipeIngredientId: 'asc' };
    }): Promise<
      {
        id: string;
        recipeIngredientId: string;
        ratioToGrams: unknown;
        note: string | null;
        ingredient: { id: string; code: string; nameRu: string };
      }[]
    >;
  };
}

/** Причина отказа блюда для пользователя (текст, пригодный для показа). */
function safetyReason(detail: string): string {
  return detail;
}

@Injectable()
export class RecipesService {
  constructor(
    @Inject(PRISMA_TOKEN) private readonly db: RecipesDbPort,
    @Inject(CATALOG_SERVICE_TOKEN) private readonly catalog: CatalogService,
    @Inject(USER_CONTEXT_SERVICE_TOKEN) private readonly userContext: UserContextPort & { build(userId: string): Promise<UserContext> },
    @Inject(AUDIT_SERVICE_TOKEN) private readonly audit: AuditPort,
  ) {}

  // ─────────────────────────── Поиск ───────────────────────────

  /**
   * Поиск рецептов. Анониму доступен (без персональных причин отказа).
   * КБЖУ считаются доменом из подтверждённых данных ингредиентов: если данных нет,
   * nutritionExact=false и unknownShare>0 — «примерных» калорий не выдумываем.
   */
  async search(input: RecipeSearchInput, userId: string | null): Promise<RecipeSearchResultDto> {
    const rows = await this.loadRows(userId);
    const filtered = this.applyQuery(rows, input);

    const limit = input.pageSize;
    const offset = (input.page - 1) * limit;
    const page = filtered.slice(offset, offset + limit);

    return {
      items: page.map((row) => this.toListItem(row)),
      total: filtered.length,
      limit,
      offset,
    };
  }

  /**
   * Полный вид рецепта (по id или slug). Для анонима персональная безопасность не вычисляется.
   * Питательная ценность считается на штатное число порций рецепта: servingsDefault — это
   * то, на сколько порций разложены количества ингредиентов.
   */
  async detail(idOrSlug: string, userId: string | null): Promise<RecipeDetailDto> {
    const recipe = await this.findRecipe(idOrSlug);

    const ingredientIds = [...new Set(recipe.ingredients.map((row) => row.ingredientId))];
    const ingredientsById = await this.catalog.loadIngredients(ingredientIds);
    const unitsById = await this.catalog.loadUnits();

    const nutrition = computeRecipeNutrition({
      recipe,
      servings: recipe.servingsDefault,
      lookups: { unitsById, ingredientsById },
    });

    let safety: RecipeSafetyDto;
    if (!userId || !(await this.hasProfile(userId))) {
      safety = { safeForUser: null, unsafeReasons: [], requiresAuth: true };
    } else {
      const user = await this.userContext.build(userId);
      const result = filterRecipes([recipe], ingredientsById, user);
      const rejected = result.rejected[0];
      safety = {
        safeForUser: rejected ? false : true,
        unsafeReasons: rejected ? [safetyReason(rejected.detail)] : [],
        requiresAuth: false,
      };
    }

    return {
      id: recipe.id,
      slug: recipe.slug,
      titleRu: recipe.titleRu,
      descriptionRu: recipe.descriptionRu,
      category: recipe.category,
      cuisine: recipe.cuisine,
      servingsDefault: recipe.servingsDefault,
      cookMinutes: recipe.cookMinutes,
      prepMinutes: recipe.prepMinutes,
      difficulty: recipe.difficulty,
      isVegetarian: recipe.isVegetarian,
      isVegan: recipe.isVegan,
      tags: recipe.tags,
      imageKey: recipe.imageKey,
      nutritionPerServing: nutrition.perServing,
      nutritionExact: nutrition.exact,
      unknownShare: nutrition.unknownShare,
      original: medline.find(fact => recipe.slug === `foodhero-${fact.slug}`) ?? null,
      ingredients: this.toIngredientDtos(recipe.ingredients, ingredientsById, unitsById),
      steps: recipe.steps.map((step) => ({ position: step.position, textRu: step.textRu, minutes: step.minutes })),
      equipmentCodes: recipe.equipmentCodes,
      safety,
    };
  }

  // ─────────────────────────── Избранное и исключения ───────────────────────────

  async favourites(userId: string): Promise<FavouriteRecipeDto[]> {
    const [favouriteRows, excludedRows] = await Promise.all([
      this.dbFavourites(userId),
      this.dbExclusions(userId),
    ]);
    const favouriteIds = favouriteRows.map((row) => row.recipeId);
    if (favouriteIds.length === 0) return [];

    const excludedIds = new Set(excludedRows.map((row) => row.recipeId));
    const recipes = await this.catalog.loadRecipes({ ids: favouriteIds, publishedOnly: true });
    const ingredientsById = await this.loadIngredientsFor(recipes);
    const unitsById = await this.catalog.loadUnits();
    const lookups: Lookups = { unitsById, ingredientsById };
    // Без профиля персональная оценка невозможна: отдаём избранное без статусов.
    if (!(await this.hasProfile(userId))) {
      return recipes.map((recipe) => ({
        ...this.toListItem({ view: recipe, safeForUser: null, unsafeReasons: [], lookups }),
        isFavourite: true as const,
        isExcluded: excludedIds.has(recipe.id),
      }));
    }
    const user = await this.userContext.build(userId);
    const filterResult = filterRecipes(recipes, ingredientsById, user);
    const rejectedByRecipe = new Map(filterResult.rejected.map((row) => [row.recipe.id, row]));

    return recipes.map((recipe) => {
      const rejected = rejectedByRecipe.get(recipe.id);
      const row: RecipeRow = {
        view: recipe,
        safeForUser: rejected ? false : true,
        unsafeReasons: rejected ? [safetyReason(rejected.detail)] : [],
        lookups,
      };
      return { ...this.toListItem(row), isFavourite: true as const, isExcluded: excludedIds.has(recipe.id) };
    });
  }

  /** Идемпотентно: повторная отметка не создаёт дубликат. */
  async addFavourite(userId: string, recipeIdOrSlug: string): Promise<{ favourite: true }> {
    const recipe = await this.findRecipe(recipeIdOrSlug);
    const existing = await this.db.recipeFavourite.findUnique({ where: { userId_recipeId: { userId, recipeId: recipe.id } } });
    if (!existing) {
      await this.db.recipeFavourite.create({ data: { userId, recipeId: recipe.id } });
      await this.audit.record({ actorUserId: userId, action: 'recipe.favourite.add', entity: 'Recipe', entityId: recipe.id });
    }
    return { favourite: true };
  }

  async removeFavourite(userId: string, recipeIdOrSlug: string): Promise<{ favourite: false }> {
    const recipe = await this.findRecipe(recipeIdOrSlug);
    const removed = (await this.db.recipeFavourite.deleteMany({ where: { userId, recipeId: recipe.id } })) as { count?: number };
    if ((removed.count ?? 0) > 0) {
      await this.audit.record({ actorUserId: userId, action: 'recipe.favourite.remove', entity: 'Recipe', entityId: recipe.id });
    }
    return { favourite: false };
  }

  /** Исключение рецепта из персонального планирования (с необязательной причиной). */
  async exclude(userId: string, recipeIdOrSlug: string, reason: string | null): Promise<{ excluded: true }> {
    const recipe = await this.findRecipe(recipeIdOrSlug);
    await this.db.recipeExclusion.upsert({
      where: { userId_recipeId: { userId, recipeId: recipe.id } },
      create: { userId, recipeId: recipe.id, reason },
      update: { reason },
    });
    await this.audit.record({ actorUserId: userId, action: 'recipe.exclude.add', entity: 'Recipe', entityId: recipe.id, meta: { reason } });
    return { excluded: true };
  }

  async removeExclude(userId: string, recipeIdOrSlug: string): Promise<{ excluded: false }> {
    const recipe = await this.findRecipe(recipeIdOrSlug);
    const existing = await this.db.recipeExclusion.findUnique({ where: { userId_recipeId: { userId, recipeId: recipe.id } } });
    if (!existing) return { excluded: false };
    await this.db.recipeExclusion.deleteMany({ where: { userId, recipeId: recipe.id } });
    await this.audit.record({ actorUserId: userId, action: 'recipe.exclude.remove', entity: 'Recipe', entityId: recipe.id });
    return { excluded: false };
  }

  /**
   * Разрешённые замены ингредиентов блюда (справочник RecipeSubstitution).
   * Публично: это справочные данные рецепта, без персональных сведений.
   */
  async substitutions(idOrSlug: string): Promise<RecipeSubstitutionsDto> {
    const recipe = await this.findRecipe(idOrSlug);
    const rows = await this.db.recipeSubstitution.findMany({
      where: { recipeIngredient: { recipeId: recipe.id } },
      include: { ingredient: { select: { id: true, code: true, nameRu: true } } },
      orderBy: { recipeIngredientId: 'asc' },
    });

    const byIngredient = new Map<string, RecipeSubstituteDto[]>();
    for (const row of rows) {
      const list = byIngredient.get(row.recipeIngredientId) ?? [];
      list.push({
        id: row.id,
        recipeIngredientId: row.recipeIngredientId,
        ingredientId: row.ingredient.id,
        ingredientCode: row.ingredient.code,
        nameRu: row.ingredient.nameRu,
        ratioToGrams: row.ratioToGrams === null ? null : num(row.ratioToGrams, 0),
        note: row.note,
      });
      byIngredient.set(row.recipeIngredientId, list);
    }

    return {
      recipeId: recipe.id,
      slug: recipe.slug,
      items: recipe.ingredients.map((row) => ({
        recipeIngredientId: row.id,
        ingredientId: row.ingredientId,
        quantity: row.quantity,
        substitutes: byIngredient.get(row.id) ?? [],
      })),
    };
  }

  // ─────────────────────────── Служебное ───────────────────────────

  /** Рецепт по uuid или slug; неопубликованный или неизвестный → 404. */
  private async findRecipe(idOrSlug: string): Promise<RecipeView> {
    const byId = await this.catalog.loadRecipes({ ids: [idOrSlug], publishedOnly: true });
    const byIdRow = byId[0];
    if (byIdRow) return byIdRow;

    // CatalogRepository фильтрует только по id, поэтому slug берём напрямую из Prisma.
    const row = await this.db.recipe.findFirst({
      where: { slug: idOrSlug, isPublished: true },
      select: { id: true },
    });
    if (!row) throw notFound('Рецепт не найден или ещё не опубликован');

    const loaded = await this.catalog.loadRecipes({ ids: [row.id], publishedOnly: true });
    const recipe = loaded[0];
    if (!recipe) throw notFound('Рецепт не найден или ещё не опубликован');
    return recipe;
  }

  private async loadRows(userId: string | null): Promise<RecipeRow[]> {
    const recipes = await this.catalog.loadRecipes({ publishedOnly: true });
    if (recipes.length === 0) return [];

    const ingredientsById = await this.loadIngredientsFor(recipes);
    const unitsById = await this.catalog.loadUnits();
    const lookups: Lookups = { unitsById, ingredientsById };

    // Каталог открыт и без заполненного профиля: персональные фильтры не применяются,
    // блюда выдаются со статусом «оценка недоступна» (safeForUser = null).
    if (!userId || !(await this.hasProfile(userId))) {
      return recipes.map((view) => ({ view, safeForUser: null, unsafeReasons: [], lookups }));
    }

    const user = await this.userContext.build(userId);
    const result = filterRecipes(recipes, ingredientsById, user);

    // Отказавшие блюда остаются в выдаче с unsafeReasons: пользователь видит, почему
    // блюдо ему не подходит, а не получает пустой список без объяснения.
    return [
      ...result.accepted.map((view) => ({ view, safeForUser: true as boolean | null, unsafeReasons: [] as string[], lookups })),
      ...result.rejected.map((row) => ({
        view: row.recipe,
        safeForUser: false as boolean | null,
        unsafeReasons: [safetyReason(row.detail)],
        lookups,
      })),
    ];
  }

  private applyQuery(rows: RecipeRow[], input: RecipeSearchInput): RecipeRow[] {
    const query = input.q?.trim().toLowerCase();
    return rows.filter((row) => {
      const recipe = row.view;
      if (query) {
        const haystack = [recipe.titleRu, recipe.descriptionRu, ...recipe.tags].join(' ').toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (input.category && recipe.category !== input.category) return false;
      if (input.cuisine && input.cuisine.length > 0 && !input.cuisine.includes(recipe.cuisine as never)) return false;
      if (input.tags && input.tags.length > 0) {
        const wanted = input.tags.map((tag) => tag.toLowerCase());
        const have = recipe.tags.map((tag) => tag.toLowerCase());
        if (!wanted.every((tag) => have.includes(tag))) return false;
      }
      if (input.maxCookMinutes !== undefined && recipe.cookMinutes > input.maxCookMinutes) return false;
      if (input.difficulties && input.difficulties.length > 0 && !input.difficulties.includes(recipe.difficulty)) return false;
      if (input.vegetarianOnly && !recipe.isVegetarian) return false;
      if (input.veganOnly && !recipe.isVegan) return false;
      return true;
    });
  }

  private toListItem(row: RecipeRow): RecipeListItemDto {
    const recipe = row.view;
    const nutrition = computeRecipeNutrition({ recipe, servings: recipe.servingsDefault, lookups: row.lookups });
    return {
      id: recipe.id,
      slug: recipe.slug,
      titleRu: recipe.titleRu,
      descriptionRu: recipe.descriptionRu,
      category: recipe.category,
      cuisine: recipe.cuisine,
      servingsDefault: recipe.servingsDefault,
      cookMinutes: recipe.cookMinutes,
      prepMinutes: recipe.prepMinutes,
      difficulty: recipe.difficulty,
      isVegetarian: recipe.isVegetarian,
      isVegan: recipe.isVegan,
      tags: recipe.tags,
      imageKey: recipe.imageKey,
      nutritionPerServing: nutrition.perServing,
      nutritionExact: nutrition.exact,
      unknownShare: nutrition.unknownShare,
      safeForUser: row.safeForUser,
      unsafeReasons: row.unsafeReasons,
    };
  }

  private toIngredientDtos(
    rows: RecipeIngredientView[],
    ingredientsById: Map<string, IngredientView>,
    unitsById: Map<string, UnitView>,
  ): RecipeIngredientDto[] {
    return rows.map((row) => ({
      id: row.id,
      ingredientId: row.ingredientId,
      nameRu: ingredientsById.get(row.ingredientId)?.nameRu ?? '—',
      nutritionSource: ingredientsById.get(row.ingredientId)?.nutrition?.sourceName ?? null,
      quantity: row.quantity,
      unit: unitsById.get(row.unitId)?.nameRu ?? '—',
      isOptional: row.isOptional,
      isMain: row.isMain,
      note: row.note,
    }));
  }

  private async loadIngredientsFor(recipes: RecipeView[]): Promise<Map<string, IngredientView>> {
    const ids = [...new Set(recipes.flatMap((recipe) => recipe.ingredients.map((row) => row.ingredientId)))];
    return this.catalog.loadIngredients(ids);
  }

  /** Профиль заполнен? Для просмотра каталога не обязателен, для персональной оценки — да. */
  private async hasProfile(userId: string): Promise<boolean> {
    const profile = await this.db.userProfile.findUnique({ where: { userId }, select: { id: true } });
    return profile !== null;
  }

  private dbFavourites(userId: string): Promise<{ recipeId: string }[]> {
    return this.db.recipeFavourite.findMany({ where: { userId }, select: { recipeId: true } });
  }

  private dbExclusions(userId: string): Promise<{ recipeId: string }[]> {
    return this.db.recipeExclusion.findMany({ where: { userId }, select: { recipeId: true } });
  }
}
