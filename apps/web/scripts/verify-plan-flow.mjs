/**
 * Второй прогон: только цепочка план -> корзина -> список покупок -> редактирование приёма.
 * Порядок выстроен так, как это сделает веб: генерация, пересчёт корзины, затем список.
 *
 *   node apps/web/scripts/verify-plan-flow.mjs
 */
import { createApiClient } from '@nutriweek/api-client';

const BASE = process.env.API_BASE ?? 'http://127.0.0.1:3001/api/v1';
const cookieJar = new Map();

const fetchLike = async (url, init) => {
  const headers = { ...init.headers };
  const cookie = [...cookieJar.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  if (cookie) headers.cookie = cookie;
  const response = await fetch(url, { method: init.method, headers, body: init.body });
  const rawCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  for (const raw of rawCookies) {
    const [pair] = raw.split(';');
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (value.length === 0) cookieJar.delete(name);
    else cookieJar.set(name, value);
  }
  return { status: response.status, ok: response.ok, headers: response.headers, text: () => response.text() };
};

const api = createApiClient({ baseUrl: BASE, fetch: fetchLike });

let stepNumber = 0;
async function step(label, fn) {
  stepNumber += 1;
  try {
    const value = await fn();
    const text = JSON.stringify(value ?? null);
    console.log(`\n[${stepNumber}] OK  ${label}`);
    console.log(`    ${text.length > 900 ? `${text.slice(0, 900)}…[сокращено]` : text}`);
    return value;
  } catch (error) {
    console.log(`\n[${stepNumber}] ERR ${label} -> status=${error?.status ?? '?'} code=${error?.code ?? '?'} msg=${error?.message ?? String(error)}`);
    const details = error?.details;
    if (details) console.log(`    details: ${JSON.stringify(details).slice(0, 400)}`);
    return null;
  }
}

function summarizePlan(plan) {
  if (!plan) return null;
  return {
    keys: Object.keys(plan),
    id: plan.id,
    status: plan.status,
    startDate: plan.startDate,
    daysCount: plan.daysCount,
    householdSize: plan.householdSize,
    budgetKopecks: plan.budgetKopecks,
    usesDemoCatalog: plan.usesDemoCatalog,
    optimalGuaranteed: plan.optimalGuaranteed,
    generator: plan.generator,
    version: plan.version,
    target: plan.target,
    safetyNotices: plan.safetyNotices,
    warnings: plan.warnings,
    energyCoverage: plan.energyCoverage,
    perPersonPerDay: plan.perPersonPerDay,
    cookMinutesPerDay: plan.cookMinutesPerDay,
    nutrition: plan.nutrition,
    rejectedSampleCount: plan.rejectedCandidatesSample?.length,
    decisionLogSample: plan.decisionLogSample,
    firstDay: plan.days?.[0]
      ? {
          date: plan.days[0].date,
          cookMinutes: plan.days[0].cookMinutes,
          meals: plan.days[0].meals.map((meal) => ({
            id: meal.id,
            mealType: meal.mealType,
            servings: meal.servings,
            isManual: meal.isManual,
            minutes: meal.minutes,
            recipe: { id: meal.recipe?.id, slug: meal.recipe?.slug, titleRu: meal.recipe?.titleRu, category: meal.recipe?.category, cookMinutes: meal.recipe?.cookMinutes, nutritionExact: meal.recipe?.nutritionExact, kcal: meal.recipe?.nutritionPerServing?.kcal },
          })),
        }
      : null,
  };
}

const email = `web.plan.${Date.now()}@example.com`;
console.log(`API: ${BASE}\nПользователь: ${email}`);

await step('auth.register', () =>
  api.auth.register({ email, password: 'PlanPass2026!', displayName: 'План-прогон', timezone: 'Europe/Moscow', consentAccepted: true, consentVersion: '2026-12' }),
);
const equipment = await step('reference.equipment (все)', () => api.reference.equipment());
const retailers = await step('retailers.list', () => api.retailers.list());
const stores = await step('catalog.stores(Москва)', () => api.catalog.stores('Москва'));
const retailerCodes = (retailers?.retailers ?? []).map((item) => item.code);

await step('users.saveProfile', () =>
  api.users.saveProfile({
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
  }),
);
await step('users.savePreferences', () =>
  api.users.savePreferences({
    goals: ['BALANCED'],
    cuisines: ['HOME', 'EVERYDAY'],
    complexityAllowance: ['EASY', 'MEDIUM', 'HARD'],
    dislikedCategories: [],
    favouriteIngredientIds: [],
    dislikedIngredientIds: [],
    spiceLevel: 2,
    varietyLevel: 5,
    maxCookMinutesPerMeal: 90,
    maxCookMinutesPerDay: 300,
    maxRepeatSameRecipePerWeek: 5,
  }),
);
await step('users.saveRestrictions (пусто)', () => api.users.saveRestrictions({ allergenIds: [], allergenSeverities: [], restrictionCodes: [], personalExclusions: [] }));
await step('users.saveOrganization (всё оборудование)', () =>
  api.users.saveOrganization({
    householdSize: 2,
    mealsPerDay: 3,
    useBreakfast: true,
    useLunch: true,
    useDinner: true,
    useSnacks: false,
    batchCooking: true,
    equipmentCodes: (equipment ?? []).map((item) => item.code),
  }),
);
await step('users.saveBudgetRetailers (все сети, все магазины)', () =>
  api.users.saveBudgetRetailers({
    weeklyBudgetKopecks: 900000,
    budgetPerPerson: false,
    retailerCodes,
    city: 'Москва',
    storeIds: (stores?.stores ?? []).map((item) => item.id),
    allowMultiStore: true,
    includeDeliveryInBudget: true,
    preferredRetailers: retailerCodes,
    pantryItems: [],
  }),
);
await step('users.completeOnboarding', () => api.users.completeOnboarding());

const plan = await step('plans.generate (7 дней)', () => api.plans.generate({ daysCount: 7, householdSize: 2, weeklyBudgetKopecks: 900000, retailerCodes, allowDemoCatalogFallback: true, idempotencyKey: `plan-${Date.now()}` }));
console.log(`\n     сводка плана: ${JSON.stringify(summarizePlan(plan)).slice(0, 1400)}`);
for (const key of ['energyCoverage', 'perPersonPerDay', 'cookMinutesPerDay', 'nutrition', 'rejectedCandidatesSample', 'decisionLogSample', 'safetyNotices', 'warnings']) {
  console.log(`     план.${key} = ${JSON.stringify(plan?.[key])?.slice(0, 500)}`);
}
const planId = plan?.id ?? null;

await step('baskets.latest(planId) до пересчёта', () => api.baskets.latest(planId));
const basket = await step('baskets.recalc', () => api.baskets.recalc({ mealPlanId: planId, idempotencyKey: `recalc-${Date.now()}` }));
for (const key of ['unmetDemands', 'remediations', 'priceFreshness', 'warnings', 'stores', 'items']) {
  console.log(`     корзина.${key} = ${JSON.stringify(basket?.[key])?.slice(0, 600)}`);
}
await step('baskets.byId', () => api.baskets.byId(basket.id));
const latest = await step('baskets.latest(planId) после пересчёта', () => api.baskets.latest(planId));
const lists = await step('shopping.lists', () => api.shopping.lists());
const listId = lists?.[0]?.id ?? basket?.shoppingListId ?? null;
const list = await step('shopping.view(listId)', () => api.shopping.view(listId));

const firstItem = list?.groups?.[0]?.items?.[0] ?? null;
await step('shopping.updateItem isChecked', () => api.shopping.updateItem({ itemId: firstItem.id, isChecked: true }));
await step('shopping.updateItem excluded', () => api.shopping.updateItem({ itemId: firstItem.id, isExcluded: true }));
await step('shopping.updateItem packages=3', () => api.shopping.updateItem({ itemId: firstItem.id, quantityPackages: 3 }));
const candidates = await step('catalog.products({q:"огурец"}) для замены', () => api.catalog.products({ q: 'огурец' }));
if (candidates?.items?.[0]) {
  await step('shopping.replaceItemProduct', () => api.shopping.replaceItemProduct({ itemId: firstItem.id, productId: candidates.items[0].id }));
}
await step('shopping.view после правок', () => api.shopping.view(listId));
await step('shopping.close', () => api.shopping.close(listId));

const meals = plan?.days?.[0]?.meals ?? [];
const lunch = meals.find((meal) => meal.mealType === 'LUNCH') ?? meals[1] ?? meals[0];
const alternatives = await step('recipes.search (category MAIN) для замены приёма', () => api.recipes.search({ category: 'MAIN' }));
const altRecipe = alternatives?.items?.find((item) => item.id !== lunch?.recipe?.id);
await step('plans.setServings', () => api.plans.setServings({ mealId: lunch.id, servings: 4 }));
const mealCard = await step('recipes.bySlug (карточка блюда приёма)', () => api.recipes.bySlug(lunch.recipe.slug));
await step('plans.substituteIngredient', () =>
  api.plans.substituteIngredient({
    mealId: lunch.id,
    recipeIngredientId: mealCard.ingredients[0].id,
    ingredientId: mealCard.ingredients[1]?.ingredientId ?? mealCard.ingredients[0].ingredientId,
  }),
);
await step('plans.replaceMeal с recipeId', () =>
  api.plans.replaceMeal({ mealId: lunch.id, recipeId: altRecipe.id }).then((value) => ({ keys: Object.keys(value), meal: value.meal ? { id: value.meal.id, slug: value.meal.recipe?.slug } : null })),
);
await step('plans.replaceMeal с excludeRecipeIds', () => api.plans.replaceMeal({ mealId: lunch.id, excludeRecipeIds: [lunch.recipe.id] }));
await step('plans.excludeMeal', () => api.plans.excludeMeal({ mealId: lunch.id, reason: 'проверка кнопки' }));
await step('plans.byId после правок', () => api.plans.byId(planId).then((value) => ({ version: value.version, status: value.status, days: value.days.length, firstDayMeals: value.days[0].meals.map((m) => `${m.mealType}:${m.recipe.titleRu}:${m.servings} порц`) })));
await step('baskets.recalc после правок плана', () => api.baskets.recalc({ mealPlanId: planId, idempotencyKey: `recalc2-${Date.now()}` }));
await step('plans.generate повторно (тот же idempotencyKey)', () =>
  api.plans.generate({ daysCount: 7, householdSize: 2, weeklyBudgetKopecks: 900000, retailerCodes, allowDemoCatalogFallback: true, idempotencyKey: `plan-${Date.now()}` }).then((value) => ({ id: value.id, version: value.version })),
);
await step('plans.generate (14 дней, бюджет маленький)', () =>
  api.plans.generate({ daysCount: 14, householdSize: 4, weeklyBudgetKopecks: 60000, retailerCodes, allowDemoCatalogFallback: true, idempotencyKey: `plan-small-${Date.now()}` }).then((value) => ({ id: value.id, warnings: value.warnings, optimalGuaranteed: value.optimalGuaranteed, rejected: value.rejectedCandidatesSample })),
);
await step('plans.current (активный план после повторной генерации)', () => api.plans.current().then((value) => ({ id: value.id, daysCount: value.daysCount, version: value.version })));
await step('auth.logout', () => api.auth.logout());
console.log('\nПрогон цепочки завершён.');
