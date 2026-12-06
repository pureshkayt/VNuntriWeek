/**
 * Ручная проверка веб-сценариев против реального API (127.0.0.1:3001) через @nutriweek/api-client.
 * Скрипт не трогает apps/api: он только вызывает маршруты и печатает, что реально вернулось.
 *
 *   node apps/web/scripts/verify-api-flow.mjs
 *   node apps/web/scripts/verify-api-flow.mjs --keep   (не выходить из сессии)
 */
import { createApiClient } from '@nutriweek/api-client';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:3001/api/v1';
const cookieJar = new Map();

function cookieHeader() {
  return [...cookieJar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

const fetchLike = async (url, init) => {
  const headers = { ...init.headers };
  const cookie = cookieHeader();
  if (cookie) headers.cookie = cookie;
  const response = await fetch(url, { method: init.method, headers, body: init.body });
  const rawCookies =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const raw of rawCookies) {
    const [pair] = raw.split(';');
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (value.length === 0) cookieJar.delete(name);
    else cookieJar.set(name, value);
  }
  return {
    status: response.status,
    ok: response.ok,
    headers: response.headers,
    text: () => response.text(),
  };
};

const api = createApiClient({ baseUrl: BASE, fetch: fetchLike });

let stepNumber = 0;
async function step(label, fn) {
  stepNumber += 1;
  try {
    const value = await fn();
    const text = JSON.stringify(value ?? null);
    console.log(`\n[${stepNumber}] OK  ${label}`);
    console.log(`    ${text.length > 700 ? `${text.slice(0, 700)}…[сокращено]` : text}`);
    return value;
  } catch (error) {
    const details = error && typeof error === 'object' ? JSON.stringify(error.details ?? null) : '';
    console.log(`\n[${stepNumber}] ERR ${label} -> status=${error?.status ?? '?'} code=${error?.code ?? '?'} msg=${error?.message ?? String(error)}`);
    if (details && details !== 'null') console.log(`    details: ${details.slice(0, 400)}`);
    return null;
  }
}

function compact(value, keys) {
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(keys.map((key) => [key, value[key]]));
}

const email = `web.probe.${Date.now()}@example.com`;
const password = 'ProbePass2026!';

console.log(`API: ${BASE}\nПользователь прогона: ${email}`);

await step('health.ping', () => api.health.ping());
await step('health.ready', () => api.health.ready());

const registered = await step('auth.register', () =>
  api.auth.register({
    email,
    password,
    displayName: 'Прогон Web',
    timezone: 'Europe/Moscow',
    consentAccepted: true,
    consentVersion: '2026-12',
  }),
);
if (!registered) process.exit(1);

await step('auth.session', () => api.auth.session());
const snapshotBefore = await step('users.me (после регистрации)', () => api.users.me());
await step('nutrition.targets (профиль пуст -> ожили 400)', () => api.nutrition.targets());

const profile = {
  birthDate: '1990-05-15',
  sex: 'FEMALE',
  heightCm: 168,
  weightKg: 64.5,
  activityLevel: 'LIGHT',
  jobActivity: 'MIXED',
  trainingPerWeek: 2,
  trainingIntensity: 'LOW',
  isPregnantOrLactating: false,
  hasChronicDisease: false,
  hasEatingDisorderHistory: false,
};

await step('users.saveProfile', () => api.users.saveProfile(profile));
await step('nutrition.preview', () => api.nutrition.preview({ ...profile, goals: ['BALANCED'] }));
const targets = await step('nutrition.targets', () => api.nutrition.targets());
await step('nutrition.rules', () => api.nutrition.rules());

const enums = await step('reference.enums (ключи)', () => {
  const value = api.reference.enums();
  return value.then((result) => Object.keys(result));
});
const allergens = await step('reference.allergens (первые 3)', () =>
  api.reference.allergens().then((items) => items.slice(0, 3).map((item) => compact(item, ['id', 'code', 'nameRu', 'severity']))),
);
const restrictionRefs = await step('reference.restrictions (первые 3)', () =>
  api.reference.restrictions().then((items) => items.slice(0, 3).map((item) => compact(item, ['id', 'code', 'nameRu', 'kind', 'isHard']))),
);
const equipment = await step('reference.equipment (все коды)', () => api.reference.equipment());
await step('reference.units (первые 3)', () =>
  api.reference.units().then((items) => items.slice(0, 3).map((item) => compact(item, ['id', 'code', 'nameRu', 'kind']))),
);
await step('reference.tags (первые 5)', () => api.reference.tags().then((items) => items.slice(0, 5)));
const ingredients = await step('reference.ingredients({q:"яйцо"})', () =>
  api.reference.ingredients({ q: 'яйцо', limit: 3 }),
);
await step('reference.ingredients({}) без q', () =>
  api.reference.ingredients({ limit: 2 }).then((items) => items.map((item) => item.nameRu)),
);

const ingredientIds = (ingredients ?? []).map((item) => item.id);

await step('users.savePreferences', () =>
  api.users.savePreferences({
    goals: ['BALANCED'],
    cuisines: ['HOME', 'EVERYDAY'],
    complexityAllowance: ['EASY', 'MEDIUM'],
    dislikedCategories: [],
    favouriteIngredientIds: ingredientIds.slice(0, 1),
    dislikedIngredientIds: [],
    spiceLevel: 1,
    varietyLevel: 4,
    maxCookMinutesPerMeal: 60,
    maxCookMinutesPerDay: 180,
    maxRepeatSameRecipePerWeek: 3,
  }),
);
await step('users.saveRestrictions', () =>
  api.users.saveRestrictions({
    allergenIds: allergens?.[0] ? [allergens[0].id] : [],
    allergenSeverities: allergens?.[0] ? [{ allergenId: allergens[0].id, severity: 'MODERATE' }] : [],
    restrictionCodes: [],
    personalExclusions: ['печень'],
  }),
);
await step('users.me (проверить personalExclusions и preferences)', () =>
  api.users.me().then((value) => ({
    missingForPlan: value.missingForPlan,
    allergens: value.allergens.map((item) => `${item.code}/${item.severity}`),
    restrictions: value.restrictions.map((item) => item.code),
    preferenceKeys: Object.keys(value.preferences ?? {}),
    hasPersonalExclusions: 'personalExclusions' in (value.preferences ?? {}),
  })),
);
await step('users.saveOrganization', () =>
  api.users.saveOrganization({
    householdSize: 2,
    mealsPerDay: 3,
    useBreakfast: true,
    useLunch: true,
    useDinner: true,
    useSnacks: true,
    batchCooking: false,
    equipmentCodes: (equipment ?? []).map((item) => item.code),
  }),
);

const retailers = await step('retailers.list (ключи и деньги)', () => api.retailers.list());
const retailerCodes = (retailers?.retailers ?? []).map((item) => item.code);

const stores = await step('catalog.stores(Москва)', () => api.catalog.stores('Москва'));

await step('users.saveBudgetRetailers', () =>
  api.users.saveBudgetRetailers({
    weeklyBudgetKopecks: 900000,
    budgetPerPerson: false,
    retailerCodes: retailerCodes.slice(0, 3),
    city: 'Москва',
    storeIds: (stores?.stores ?? []).slice(0, 2).map((item) => item.id),
    allowMultiStore: true,
    includeDeliveryInBudget: true,
    preferredRetailers: retailerCodes.slice(0, 3),
    pantryItems: [],
  }),
);

await step('catalog.retailers', () =>
  api.catalog.retailers().then((value) => ({ keys: Object.keys(value), first: value.retailers[0], notice: value.notice })),
);
const products = await step('catalog.products({q:"яйцо"})', () => api.catalog.products({ q: 'яйцо' }));
await step('catalog.product(:id)', () => api.catalog.product(products.items[0].id).then((item) => compact(item, ['id', 'titleRu', 'priceKopecks', 'freshnessLabel'])));
await step('catalog.syncRuns', () => api.catalog.syncRuns());
await step('retailers.sync (ожидаем отказ: syncEnabled=false)', () =>
  api.retailers.sync({ retailerCode: retailerCodes[0] ?? 'magnit', force: false }),
);
await step('retailers.syncRuns', () => api.retailers.syncRuns());

const plan = await step('plans.generate (7 дней)', () =>
  api.plans
    .generate({
      daysCount: 7,
      householdSize: 2,
      weeklyBudgetKopecks: 900000,
      retailerCodes: retailerCodes.slice(0, 3),
      allowDemoCatalogFallback: true,
      idempotencyKey: `probe-${Date.now()}`,
    })
    .then((value) => ({
      keys: Object.keys(value),
      daysCount: value.daysCount,
      planId: value.id ?? value.planId,
      status: value.status,
      warnings: value.warnings,
      usesDemoCatalog: value.usesDemoCatalog,
      nutrition: value.nutrition,
      rejectedCount: value.rejectedCandidatesSample?.length,
      firstDayMeals: value.days?.[0]?.meals?.map((meal) => ({
        id: meal.id,
        mealType: meal.mealType,
        servings: meal.servings,
        minutes: meal.minutes,
        recipeSlug: meal.recipe?.slug,
        recipeTitle: meal.recipe?.titleRu,
      })),
    })),
);
const planId = plan?.planId ?? null;
await step('plans.current', () => api.plans.current().then((value) => compact(value, ['id', 'daysCount', 'status', 'startDate'])));

const basket = await step('baskets.latest(planId)', () =>
  api.baskets.latest(planId).then((value) => ({
    keys: Object.keys(value),
    id: value.id,
    status: value.status,
    isFeasible: value.isFeasible,
    usesDemoCatalog: value.usesDemoCatalog,
    totalKopecks: value.totalKopecks,
    deliveryKopecks: value.deliveryKopecks,
    budgetKopecks: value.budgetKopecks,
    unmetDemands: value.unmetDemands?.slice(0, 3),
    remediations: value.remediations?.slice(0, 3),
    priceFreshness: value.priceFreshness,
    stores: value.stores,
    shoppingListId: value.shoppingListId,
    itemCount: value.items?.length,
    firstItem: value.items?.[0],
  })),
);

const lists = await step('shopping.lists', () => api.shopping.lists());
const listId = lists?.[0]?.id ?? basket?.shoppingListId ?? null;
const list = await step('shopping.view(listId)', () => api.shopping.view(listId));

const firstItemId = list?.groups?.[0]?.items?.[0]?.id ?? null;
await step('shopping.updateItem (isChecked=true)', () =>
  api.shopping.updateItem({ itemId: firstItemId, isChecked: true }),
);
await step('shopping.updateItem (quantityPackages=2)', () =>
  api.shopping.updateItem({ itemId: firstItemId, quantityPackages: 2 }),
);
await step('shopping.replaceItemProduct (товар из каталога)', () =>
  api.shopping.replaceItemProduct({ itemId: firstItemId, productId: products.items[1]?.id ?? products.items[0].id }),
);
await step('baskets.recalc', () =>
  api.baskets.recalc({ mealPlanId: planId, idempotencyKey: `probe-recalc-${Date.now()}` }).then((value) => compact(value, ['id', 'status', 'totalKopecks', 'isFeasible'])),
);

const mealId = plan?.firstDayMeals?.[0]?.id ?? null;
const currentPlan = await step('plans.byId (для replace/exclude)', () =>
  api.plans.byId(planId).then((value) => ({
    days: value.days.length,
    meals: value.days[0].meals.map((meal) => ({ id: meal.id, type: meal.mealType, recipeId: meal.recipe?.id, slug: meal.recipe?.slug })),
  })),
);
const targetMeal = currentPlan?.meals?.[1] ?? currentPlan?.meals?.[0];
await step('plans.replaceMeal (автоподбор)', () =>
  api.plans.replaceMeal({ mealId: targetMeal.id, excludeRecipeIds: [targetMeal.recipeId] }).then((value) => ({
    keys: Object.keys(value),
    meal: value.meal ? { id: value.meal.id, slug: value.meal.recipe?.slug } : null,
  })),
);
await step('plans.setServings', () => api.plans.setServings({ mealId: targetMeal.id, servings: 4 }).then((value) => compact(value, Object.keys(value))));
await step('plans.excludeMeal', () => api.plans.excludeMeal({ mealId: targetMeal.id, reason: 'проверка веб-кнопки' }));

const recipes = await step('recipes.search({q:"творог"})', () =>
  api.recipes.search({ q: 'творог' }).then((value) => ({
    keys: Object.keys(value),
    total: value.total,
    limit: value.limit,
    offset: value.offset,
    first: value.items?.[0] ? compact(value.items[0], ['slug', 'titleRu', 'category', 'cuisine', 'difficulty', 'nutritionExact', 'safeForUser']) : null,
  })),
);
await step('recipes.search (category MAIN)', () =>
  api.recipes.search({ category: 'MAIN' }).then((value) => ({ total: value.total, cuisines: value.items.slice(0, 4).map((item) => item.cuisine) })),
);
await step('recipes.search (без фильтров: сколько блюд доступно)', () =>
  api.recipes.search({}).then((value) => ({ items: value.items.length, total: value.total, limit: value.limit })),
);

const slug = recipes?.first?.slug ?? 'apple-cottage-dessert';
await step(`recipes.bySlug(${slug})`, () =>
  api.recipes.bySlug(slug).then((value) => ({
    keys: Object.keys(value),
    ingredients: value.ingredients?.slice(0, 2),
    steps: value.steps?.slice(0, 2),
    equipmentCodes: value.equipmentCodes,
    safety: value.safety,
  })),
);
await step('recipes.addFavourite', () => api.recipes.addFavourite(slug));
await step('recipes.favourites', () => api.recipes.favourites());
await step('recipes.substitutions', () => api.recipes.substitutions(slug));
await step('recipes.exclude', () => api.recipes.exclude(slug, 'проверка'));
await step('users.me (excludedRecipes)', () => api.users.me().then((value) => value.excludedRecipes));
await step('recipes.removeExclusion', () => api.recipes.removeExclusion(slug));
await step('recipes.removeFavourite', () => api.recipes.removeFavourite(slug));

const substituteTarget = await step('reference.ingredients({q:"огурец"})', () =>
  api.reference.ingredients({ q: 'огурец', limit: 2 }),
);
await step('plans.substituteIngredient', () =>
  api.recipes
    .bySlug(targetMeal.slug)
    .then((card) =>
      api.plans.substituteIngredient({
        mealId: targetMeal.id,
        recipeIngredientId: card.ingredients?.[0]?.id ?? '',
        ingredientId: substituteTarget?.[0]?.id ?? ingredientIds[0],
      }),
    )
    .then((value) => ({ keys: Object.keys(value), sample: JSON.stringify(value).slice(0, 300) })),
);

await step('users.addPantry', () =>
  api.users.addPantry({ ingredientId: substituteTarget?.[0]?.id ?? ingredientIds[0], quantityGrams: 500, expiryDate: '2026-12-20' }),
);
const pantry = await step('users.pantry', () => api.users.pantry());
await step('users.updatePantry', () => api.users.updatePantry(pantry[0].id, { quantityGrams: 300 }));
await step('users.updateWeight', () => api.users.updateWeight({ weightKg: 65.2 }));
await step('users.updateDisplayName', () => api.users.updateDisplayName({ displayName: 'Прогон Web 2' }));

await step('telegram.status', () => api.telegram.status());
await step('telegram.linkCode (ожидаем 503 INTEGRATION_UNAVAILABLE)', () => api.telegram.linkCode());
await step('telegram.unlink', () => api.telegram.unlink());

await step('auth.sessions', () => api.auth.sessions());
const sessions = await api.auth.sessions().catch(() => []);
const other = (sessions ?? []).find((item) => !item.current);
await step('auth.revokeSession (не текущая)', () => (other ? api.auth.revokeSession(other.id) : Promise.resolve({ skipped: true })));

await step('users.exportData (ключи)', () => api.users.exportData().then((value) => Object.keys(value)));
await step('plans.archive', () => api.plans.archive(planId).then((value) => compact(value, Object.keys(value))));
await step('shopping.close', () => (listId ? api.shopping.close(listId) : Promise.resolve({ skipped: true })));
await step('users.me (итог)', () => api.users.me().then((value) => ({ missingForPlan: value.missingForPlan, favourites: value.favourites.length })));
await step('auth.logout', () => api.auth.logout());
await step('auth.session (после выхода -> 401)', () => api.auth.session());

console.log('\nПрогон завершён.');
