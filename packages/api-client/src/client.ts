/**
 * Типизированный клиент NutriWeek API.
 *
 * Группа методов повторяет группы маршрутов NestJS-приложения (`/api/v1/...`):
 * auth, users, nutrition, reference, retailers, plans, baskets, shopping-lists, recipes, catalog, telegram, health.
 * Права маршрутов сверены с кодом apps/api: часть catalog и recipes открыта без авторизации (@Public),
 * импорт прайса и история синхронизаций требуют роли ADMIN.
 *
 * Транспорт настраивается один раз: `createApiClient({ baseUrl, fetch, credentials, getCsrfToken, headers })`.
 */

import type {
  BudgetRetailerInput,
  ChangePasswordInput,
  CatalogImportInput,
  DisplayNameInput,
  ExcludeMealInput,
  GeneratePlanInput,
  IngredientQueryInput,
  LoginInput,
  NutritionPreviewInput,
  OnboardingProfileInput,
  OrganizationInput,
  PantryItemInput,
  PantryUpdateInput,
  PreferencesInput,
  RecipeCategory,
  RegisterInput,
  ReplaceListItemProductInput,
  ReplaceMealInput,
  RestrictionsInput,
  RetailerSyncInput,
  SetServingsInput,
  SubstituteIngredientInput,
  UpdateListItemInput,
  WeightUpdateInput,
} from '@nutriweek/shared';

import { HttpTransport, type FetchLike, type RequestOptions } from './http.js';
import type { ApiError } from './api-error.js';
import type {
  AllergenDto,
  AllergenRefDto,
  ArchiveResultDto,
  AuthUserDto,
  BasketViewDto,
  CsrfDto,
  EnumsDto,
  EquipmentRefDto,
  ExcludeMealResultDto,
  ExportDto,
  HealthDto,
  IngredientRefDto,
  NutritionPreviewDto,
  NutritionRulesDto,
  NutritionTargetsDto,
  PantryItemDto,
  PlanViewDto,
  PreferencesDto,
  CatalogImportResultDto,
  CatalogProductDto,
  CatalogRetailersDto,
  CatalogSearchResultDto,
  CatalogStoresDto,
  CatalogSyncRunDto,
  FavouriteRecipeDto,
  RecipeSubstitutionsDto,
  TelegramLinkCodeDto,
  TelegramStatusDto,
  ProfileDto,
  ReadinessDto,
  RecipeDto,
  RecipeSearchResultDto,
  ReplaceMealResultDto,
  ReplaceProductResultDto,
  RestrictionDto,
  RestrictionRefDto,
  RetailersDto,
  RetailerSyncResultDto,
  SessionDto,
  SessionUserDto,
  SetServingsResultDto,
  ShoppingListSummaryDto,
  ShoppingListViewDto,
  SubstituteResultDto,
  SyncRunDto,
  UnitRefDto,
  UpdateShoppingItemResultDto,
  UserSnapshotDto,
  WeightUpdateDto,
} from './dto.js';

/**
 * `recalcBasketSchema` в @nutriweek/shared есть, а типа `RecalcBasketInput` в пакете нет
 * (им именно пользуется apps/api/src/modules/basket/basket.controller.ts).
 * Клиент описывает форму тела сам, чтобы не зависеть от этой дыры.
 */
export interface RecalcBasketInput {
  mealPlanId: string;
  idempotencyKey?: string;
}

/**
 * Параметры поиска блюд, которые реально принимает API (проверено на запущенном сервере):
 * `q` и `category`. Остальные поля `recipeSearchSchema` через query использовать нельзя:
 * page/pageSize/maxCookMinutes — числа, vegetarianOnly/veganOnly — boolean, а query-параметры
 * приходят строками, и проверка схемы отвечает 422 «expected number/boolean, received string».
 * Списки (cuisine, difficulties, tags) сервер принимает без ошибки, но фильтр по ним не применяет.
 */
export interface RecipeSearchQuery {
  q?: string;
  category?: RecipeCategory;
  page?: number;
  pageSize?: number;
  maxCookMinutes?: number;
}

/** Рецепт, доступный как замена блюда (GET /plans/meals/:mealId/alternatives). */
export interface MealAlternativeDto {
  id: string;
  titleRu: string;
  category: string;
  difficulty: string;
  cookMinutes: number;
  imageKey: string | null;
}

export interface ApiClientOptions {
  /** По умолчанию `/api/v1` — запросы идут на тот же origin (Next.js rewrite). */
  baseUrl?: string;
  fetch?: FetchLike;
  credentials?: 'include' | 'same-origin' | 'omit';
  getCsrfToken?: () => string | null | Promise<string | null>;
  headers?: Record<string, string> | (() => Record<string, string>);
  onError?: (error: ApiError) => void;
}

export interface ApiClient {
  readonly baseUrl: string;
  readonly transport: HttpTransport;
  /** Забыть кэш CSRF-токена: нужно после входа, выхода и смены пароля. */
  invalidateCsrf(): void;

  health: {
    ping(): Promise<HealthDto>;
    ready(): Promise<ReadinessDto>;
  };

  auth: {
    csrf(): Promise<CsrfDto>;
    register(input: RegisterInput): Promise<{ user: AuthUserDto }>;
    login(input: LoginInput): Promise<{ user: AuthUserDto }>;
    guest(): Promise<{ user: AuthUserDto }>;
    logout(): Promise<null>;
    session(): Promise<{ user: SessionUserDto }>;
    sessions(): Promise<SessionDto[]>;
    revokeSession(sessionId: string): Promise<{ revoked: true }>;
    changePassword(input: ChangePasswordInput): Promise<{ revokedSessions: number }>;
    requestPasswordReset(input: { email: string }): Promise<{ accepted: boolean }>;
  };

  users: {
    me(): Promise<UserSnapshotDto>;
    updateDisplayName(input: DisplayNameInput): Promise<{ displayName: string }>;
    deleteAccount(): Promise<{ deleted: true }>;
    exportData(): Promise<ExportDto>;
    saveProfile(input: OnboardingProfileInput): Promise<ProfileDto>;
    savePreferences(input: PreferencesInput): Promise<PreferencesDto>;
    saveRestrictions(input: RestrictionsInput): Promise<{ allergens: AllergenDto[]; restrictions: RestrictionDto[] }>;
    saveOrganization(input: OrganizationInput): Promise<PreferencesDto>;
    saveBudgetRetailers(input: BudgetRetailerInput): Promise<PreferencesDto>;
    completeOnboarding(): Promise<UserSnapshotDto>;
    pantry(): Promise<PantryItemDto[]>;
    addPantry(input: PantryItemInput): Promise<PantryItemDto>;
    updatePantry(id: string, input: PantryUpdateInput): Promise<PantryItemDto>;
    removePantry(id: string): Promise<{ removed: true }>;
    updateWeight(input: WeightUpdateInput): Promise<WeightUpdateDto>;
  };

  nutrition: {
    targets(): Promise<NutritionTargetsDto>;
    preview(input: NutritionPreviewInput): Promise<NutritionPreviewDto>;
    rules(): Promise<NutritionRulesDto>;
  };

  reference: {
    enums(): Promise<EnumsDto>;
    allergens(): Promise<AllergenRefDto[]>;
    restrictions(): Promise<RestrictionRefDto[]>;
    units(): Promise<UnitRefDto[]>;
    equipment(): Promise<EquipmentRefDto[]>;
    tags(): Promise<{ id: string; code: string; nameRu: string }[]>;
    ingredients(query?: IngredientQueryInput): Promise<IngredientRefDto[]>;
    /** Подсказки городов (Яндекс.Геокодер через серверное прокси); 503 без ключа. */
    geoSuggest(q: string): Promise<{ suggestions: string[] }>;
  };

  retailers: {
    list(): Promise<RetailersDto>;
    sync(input: RetailerSyncInput): Promise<RetailerSyncResultDto>;
    syncRuns(retailerCode?: string): Promise<SyncRunDto[]>;
  };

  plans: {
    generate(input: GeneratePlanInput): Promise<PlanViewDto>;
    current(): Promise<PlanViewDto>;
    byId(planId: string): Promise<PlanViewDto>;
    archive(planId: string): Promise<ArchiveResultDto>;
    replaceMeal(input: ReplaceMealInput): Promise<ReplaceMealResultDto>;
    mealAlternatives(mealId: string): Promise<MealAlternativeDto[]>;
    setServings(input: SetServingsInput): Promise<SetServingsResultDto>;
    excludeMeal(input: ExcludeMealInput): Promise<ExcludeMealResultDto>;
    substituteIngredient(input: SubstituteIngredientInput): Promise<SubstituteResultDto>;
  };

  baskets: {
    recalc(input: RecalcBasketInput): Promise<BasketViewDto>;
    latest(planId: string): Promise<BasketViewDto>;
    byId(basketId: string): Promise<BasketViewDto>;
  };

  shopping: {
    lists(): Promise<ShoppingListSummaryDto[]>;
    view(listId: string): Promise<ShoppingListViewDto>;
    /** itemId обязателен: он попадает в URL, остальное — в теле запроса. */
    updateItem(input: UpdateListItemInput & { itemId: string }): Promise<UpdateShoppingItemResultDto>;
    replaceItemProduct(input: ReplaceListItemProductInput & { itemId: string }): Promise<ReplaceProductResultDto>;
    close(listId: string): Promise<{ closed: true }>;
  };

  /**
   * Маршруты recipes. Проверено на реальном API: список и карточка требуют авторизации
   * и заполненного профиля (иначе 400 «Нельзя строить рацион без заполненного профиля»),
   * избранное и исключения персональны.
   */
  recipes: {
    search(query: RecipeSearchQuery): Promise<RecipeSearchResultDto>;
    publisher(section:string): Promise<{items:{title:string;url:string}[];fetchedAt:string;stale:boolean}>;
    bySlug(slugOrId: string): Promise<RecipeDto>;
    favourites(): Promise<FavouriteRecipeDto[]>;
    substitutions(slugOrId: string): Promise<RecipeSubstitutionsDto>;
    addFavourite(slugOrId: string): Promise<{ favourite: true }>;
    removeFavourite(slugOrId: string): Promise<{ favourite: false }>;
    exclude(slugOrId: string, reason?: string): Promise<{ excluded: true }>;
    removeExclusion(slugOrId: string): Promise<{ excluded: false }>;
  };

  /** Каталог: справочники сетей публичны, поиск товаров и карточка — под авторизацией, импорт — ADMIN. */
  catalog: {
    retailers(): Promise<CatalogRetailersDto>;
    stores(city?: string): Promise<CatalogStoresDto>;
    products(query: { q?: string; limit?: number }): Promise<CatalogSearchResultDto>;
    product(productId: string): Promise<CatalogProductDto>;
    importPrice(input: CatalogImportInput): Promise<CatalogImportResultDto>;
    syncRuns(retailerCode?: string): Promise<CatalogSyncRunDto[]>;
  };

  telegram: {
    status(): Promise<TelegramStatusDto>;
    linkCode(): Promise<TelegramLinkCodeDto>;
    unlink(): Promise<{ unlinked: true }>;
  };
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const transport = new HttpTransport({
    baseUrl: options.baseUrl ?? '/api/v1',
    ...(options.fetch ? { fetch: options.fetch } : {}),
    credentials: options.credentials ?? 'include',
    ...(options.getCsrfToken ? { getCsrfToken: options.getCsrfToken } : {}),
    ...(options.headers ? { headers: options.headers } : {}),
    ...(options.onError ? { onError: options.onError } : {}),
  });

  const get = <T>(path: string, query?: Record<string, unknown>) => transport.request<T>('GET', path, { query });
  const post = <T>(path: string, body?: unknown, requestOptions?: RequestOptions) =>
    transport.request<T>('POST', path, { body, ...requestOptions });
  const put = <T>(path: string, body?: unknown) => transport.request<T>('PUT', path, { body });
  const patch = <T>(path: string, body?: unknown) => transport.request<T>('PATCH', path, { body });
  const del = <T>(path: string) => transport.request<T>('DELETE', path, {});

  /** После операций над сессией cookie `nw_csrf` перевыпускается: кэш обязан быть сброшен. */
  const withSessionRefresh = async <T>(run: () => Promise<T>): Promise<T> => {
    transport.invalidateCsrf();
    const result = await run();
    transport.invalidateCsrf();
    return result;
  };

  return {
    baseUrl: transport.baseUrl,
    transport,
    invalidateCsrf: () => transport.invalidateCsrf(),

    health: {
      ping: () => get<HealthDto>('/health'),
      ready: () => get<ReadinessDto>('/health/ready'),
    },

    auth: {
      csrf: () => get<CsrfDto>('/auth/csrf'),
      register: (input) => withSessionRefresh(() => post<{ user: AuthUserDto }>('/auth/register', input)),
      login: (input) => withSessionRefresh(() => post<{ user: AuthUserDto }>('/auth/login', input)),
      logout: () => withSessionRefresh(() => post<null>('/auth/logout', {})),
      session: () => get<{ user: SessionUserDto }>('/auth/session'),
      sessions: () => get<SessionDto[]>('/auth/sessions'),
      revokeSession: (sessionId) => del<{ revoked: true }>(`/auth/sessions/${encodeURIComponent(sessionId)}`),
      changePassword: (input) =>
        withSessionRefresh(() => post<{ revokedSessions: number }>('/auth/password/change', input)),
      requestPasswordReset: (input) => post<{ accepted: boolean }>('/auth/password/reset', input),
      guest: () => post<{ user: AuthUserDto }>('/auth/guest', {}),
    },

    users: {
      me: () => get<UserSnapshotDto>('/users/me'),
      updateDisplayName: (input) => patch<{ displayName: string }>('/users/me', input),
      deleteAccount: () => withSessionRefresh(() => del<{ deleted: true }>('/users/me')),
      exportData: () => get<ExportDto>('/users/me/export'),
      saveProfile: (input) => put<ProfileDto>('/users/me/profile', input),
      savePreferences: (input) => put<PreferencesDto>('/users/me/preferences', input),
      saveRestrictions: (input) =>
        put<{ allergens: AllergenDto[]; restrictions: RestrictionDto[] }>('/users/me/restrictions', input),
      saveOrganization: (input) => put<PreferencesDto>('/users/me/organization', input),
      saveBudgetRetailers: (input) => put<PreferencesDto>('/users/me/budget-retailers', input),
      completeOnboarding: () => post<UserSnapshotDto>('/users/me/onboarding/complete', { confirm: true }),
      pantry: () => get<PantryItemDto[]>('/users/me/pantry'),
      addPantry: (input) => post<PantryItemDto>('/users/me/pantry', input),
      updatePantry: (id, input) => patch<PantryItemDto>(`/users/me/pantry/${encodeURIComponent(id)}`, input),
      removePantry: (id) => del<{ removed: true }>(`/users/me/pantry/${encodeURIComponent(id)}`),
      updateWeight: (input) => patch<WeightUpdateDto>('/users/me/weight', input),
    },

    nutrition: {
      targets: () => get<NutritionTargetsDto>('/nutrition/targets'),
      preview: (input) => post<NutritionPreviewDto>('/nutrition/preview', input),
      rules: () => get<NutritionRulesDto>('/nutrition/rules'),
    },

    reference: {
      enums: () => get<EnumsDto>('/reference/enums'),
      allergens: () => get<AllergenRefDto[]>('/reference/allergens'),
      restrictions: () => get<RestrictionRefDto[]>('/reference/restrictions'),
      units: () => get<UnitRefDto[]>('/reference/units'),
      equipment: () => get<EquipmentRefDto[]>('/reference/equipment'),
      tags: () => get<{ id: string; code: string; nameRu: string }[]>('/reference/tags'),
      ingredients: (query) => get<IngredientRefDto[]>('/reference/ingredients', query as Record<string, unknown>),
      geoSuggest: (q) => get<{ suggestions: string[] }>('/reference/geo/suggest', { q }),
    },

    retailers: {
      list: () => get<RetailersDto>('/retailers'),
      sync: (input) => post<RetailerSyncResultDto>('/retailers/sync', input),
      syncRuns: (retailerCode) => get<SyncRunDto[]>('/retailers/sync-runs', { retailerCode }),
    },

    plans: {
      generate: (input) => post<PlanViewDto>('/plans/generate', input),
      current: () => get<PlanViewDto>('/plans/current'),
      byId: (planId) => get<PlanViewDto>(`/plans/${encodeURIComponent(planId)}`),
      archive: (planId) => post<ArchiveResultDto>(`/plans/${encodeURIComponent(planId)}/archive`, {}),
      replaceMeal: (input) => post<ReplaceMealResultDto>('/plans/meals/replace', input),
      mealAlternatives: (mealId) => get<MealAlternativeDto[]>(`/plans/meals/${encodeURIComponent(mealId)}/alternatives`),
      setServings: (input) => post<SetServingsResultDto>('/plans/meals/servings', input),
      excludeMeal: (input) => post<ExcludeMealResultDto>('/plans/meals/exclude', input),
      substituteIngredient: (input) => post<SubstituteResultDto>('/plans/meals/substitute', input),
    },

    baskets: {
      recalc: (input) => post<BasketViewDto>('/baskets/recalc', input),
      latest: (planId) => get<BasketViewDto>(`/baskets/latest/${encodeURIComponent(planId)}`),
      byId: (basketId) => get<BasketViewDto>(`/baskets/${encodeURIComponent(basketId)}`),
    },

    shopping: {
      lists: () => get<ShoppingListSummaryDto[]>('/shopping-lists'),
      view: (listId) => get<ShoppingListViewDto>(`/shopping-lists/${encodeURIComponent(listId)}`),
      updateItem: ({ itemId, ...body }) =>
        patch<UpdateShoppingItemResultDto>(`/shopping-lists/items/${encodeURIComponent(itemId)}`, body),
      replaceItemProduct: ({ itemId, productId }) =>
        post<ReplaceProductResultDto>(`/shopping-lists/items/${encodeURIComponent(itemId)}/product`, { productId }),
      close: (listId) => post<{ closed: true }>(`/shopping-lists/${encodeURIComponent(listId)}/close`, {}),
    },

    recipes: {
      search: (query) => get<RecipeSearchResultDto>('/recipes', query as unknown as Record<string, unknown>),
      publisher: (section) => get('/recipes/publisher-index', { section }),
      bySlug: (slugOrId) => get<RecipeDto>(`/recipes/${encodeURIComponent(slugOrId)}`),
      favourites: () => get<FavouriteRecipeDto[]>('/recipes/favourites'),
      substitutions: (slugOrId) =>
        get<RecipeSubstitutionsDto>(`/recipes/${encodeURIComponent(slugOrId)}/substitutions`),
      addFavourite: (slugOrId) => post<{ favourite: true }>(`/recipes/${encodeURIComponent(slugOrId)}/favourite`, {}),
      removeFavourite: (slugOrId) => del<{ favourite: false }>(`/recipes/${encodeURIComponent(slugOrId)}/favourite`),
      exclude: (slugOrId, reason) =>
        post<{ excluded: true }>(`/recipes/${encodeURIComponent(slugOrId)}/exclude`, reason ? { reason } : {}),
      removeExclusion: (slugOrId) => del<{ excluded: false }>(`/recipes/${encodeURIComponent(slugOrId)}/exclude`),
    },

    catalog: {
      retailers: () => get<CatalogRetailersDto>('/catalog/retailers'),
      stores: (city) => get<CatalogStoresDto>('/catalog/stores', { city }),
      products: (query) => get<CatalogSearchResultDto>('/catalog/products', query as Record<string, unknown>),
      product: (productId) => get<CatalogProductDto>(`/catalog/products/${encodeURIComponent(productId)}`),
      importPrice: (input) => post<CatalogImportResultDto>('/catalog/import', input),
      syncRuns: (retailerCode) => get<CatalogSyncRunDto[]>('/catalog/sync-runs', { retailerCode }),
    },

    telegram: {
      status: () => get<TelegramStatusDto>('/telegram/status'),
      linkCode: () => post<TelegramLinkCodeDto>('/telegram/link-code', {}),
      unlink: () => del<{ unlinked: true }>('/telegram/link'),
    },
  };
}
