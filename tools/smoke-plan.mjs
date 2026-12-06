// Сквозной смоук: регистрация → онбординг → рацион → корзина → список покупок → служебные разделы.
// Запуск: node tools/smoke-plan.mjs   (API: http://127.0.0.1:3001)
const BASE = process.env.API_BASE || 'http://127.0.0.1:3001/api/v1';

const cookies = new Map();
let csrfToken = '';
let failures = 0;

function mergeCookies(setCookieHeaders) {
  for (const line of setCookieHeaders) {
    const pair = line.split(';')[0];
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const name = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (value === '' || /expires=Thu, 01 Jan 1970/i.test(line)) cookies.delete(name);
    else cookies.set(name, value);
  }
}

async function call(method, path, body, opts = {}) {
  const headers = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json;charset=utf-8';
  if (cookies.size > 0) headers.cookie = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  if (opts.noCsrf !== true && csrfToken !== '' && method !== 'GET') headers['x-csrf-token'] = csrfToken;

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  mergeCookies(typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

function report(name, result, expected, pick) {
  const ok = expected.includes(result.status);
  if (!ok) failures += 1;
  let detail = '';
  if (typeof pick === 'function' && result.json) {
    try {
      detail = JSON.stringify(pick(result.json));
    } catch {
      detail = '';
    }
  }
  if (detail === '' && result.json) detail = JSON.stringify(result.json).slice(0, 260);
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name.padEnd(38)} ${result.status} (ожидалось ${expected.join('/')}) ${detail.slice(0, 260)}`);
  return result;
}

async function refreshCsrf() {
  const r = await call('GET', '/auth/csrf', undefined, { noCsrf: true });
  const token = r.json?.token ?? r.json?.csrfToken ?? '';
  csrfToken = String(token);
  return r;
}

const rub = (kopecks) => (kopecks / 100).toFixed(2) + ' ₽';

console.log('=== 1. Health ===');
report('GET /health', await call('GET', '/health'), [200], (b) => b.status);
report('GET /health/ready', await call('GET', '/health/ready'), [200], (b) => ({ db: b.database, demo: b.demoCatalogAllowed, sync: b.retailerSyncEnabled }));

console.log('\n=== 2. Регистрация ===');
report('GET /auth/csrf', await refreshCsrf(), [200], (b) => ({ csrfLength: String(b.token ?? b.csrfToken ?? '').length }));
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const email = `smoke.${stamp}@example.test`;
const password = 'Sm0ke-Test-Pass-2026!';
const reg = report('POST /auth/register', await call('POST', '/auth/register', {
  email,
  password,
  displayName: 'Смоук Тест',
  timezone: 'Europe/Moscow',
  consentAccepted: true,
  consentVersion: '1.0',
}), [201], (b) => ({ id: b.user?.id, role: b.user?.role }));
if (reg.status !== 201) {
  console.log('Регистрация не удалась: ' + reg.text);
  process.exit(1);
}
await refreshCsrf();

// Справочники: оборудование и сети берём из API, а не выдумываем коды.
const equipment = await call('GET', '/reference/equipment', undefined, { noCsrf: true });
const equipmentCodes = (equipment.json ?? []).map((item) => item.code);
const retailersRef = await call('GET', '/retailers', undefined, { noCsrf: true });
const retailerCodes = (retailersRef.json?.retailers ?? []).map((item) => item.code);
console.log(`     справочники: оборудование ${equipmentCodes.length} шт, сети ${retailerCodes.join(', ')}`);

console.log('\n=== 3. Онбординг (шаги 1–6) ===');
report('PUT /users/me/profile', await call('PUT', '/users/me/profile', {
  birthDate: '1990-05-14',
  sex: 'FEMALE',
  heightCm: 168,
  weightKg: 64.5,
  activityLevel: 'MODERATE',
  jobActivity: 'MIXED',
  trainingPerWeek: 3,
  trainingIntensity: 'MODERATE',
}), [200, 201]);
report('PUT /users/me/preferences', await call('PUT', '/users/me/preferences', {
  goals: ['BALANCED', 'VARIETY'],
  cuisines: ['HOME', 'EVERYDAY'],
  spiceLevel: 1,
  varietyLevel: 4,
  maxCookMinutesPerMeal: 90,
  maxCookMinutesPerDay: 300,
  complexityAllowance: ['EASY', 'MEDIUM'],
  maxRepeatSameRecipePerWeek: 2,
}), [200, 201]);
report('PUT /users/me/restrictions', await call('PUT', '/users/me/restrictions', {
  allergenIds: [],
  restrictionCodes: [],
  personalExclusions: [],
}), [200, 201]);
report('PUT /users/me/organization', await call('PUT', '/users/me/organization', {
  householdSize: 2,
  mealsPerDay: 3,
  useBreakfast: true,
  useLunch: true,
  useDinner: true,
  useSnacks: true,
  batchCooking: true,
  equipmentCodes,
}), [200, 201]);
report('PUT /users/me/budget-retailers', await call('PUT', '/users/me/budget-retailers', {
  weeklyBudgetKopecks: 600000,
  retailerCodes,
  city: 'Барнаул',
  allowMultiStore: true,
  includeDeliveryInBudget: true,
  pantryItems: [],
}), [200, 201], (b) => ({ budget: b.weeklyBudgetKopecks, step: b.onboardingStep }));
report('GET /nutrition/targets', await call('GET', '/nutrition/targets'), [200], (b) => ({
  kcal: b.target?.kcal ?? b.kcal,
  basis: b.basis ? Object.keys(b.basis).slice(0, 6) : undefined,
}));
report('POST /users/me/onboarding/complete', await call('POST', '/users/me/onboarding/complete', { confirm: true }), [200, 201]);

console.log('\n=== 4. Рацион ===');
const plan = report('POST /plans/generate', await call('POST', '/plans/generate', {
  daysCount: 7,
  idempotencyKey: `smoke-plan-${stamp}`,
}), [201, 200], (b) => b.summary ?? { id: b.id, days: b.days?.length });
const planId = plan.json?.planId ?? plan.json?.id ?? plan.json?.plan?.id ?? null;
if (!planId) {
  console.log('planId не получен: ' + plan.text.slice(0, 600));
  process.exit(1);
}
report('GET /plans/current', await call('GET', '/plans/current'), [200], (b) => ({ id: b.id, status: b.status }));
const planFull = report('GET /plans/:planId', await call('GET', `/plans/${planId}`), [200], (b) => ({
  days: b.days?.length,
  targetKcal: b.target?.kcalTarget ?? b.nutritionTarget?.kcal,
  energyCoverage: b.energyCoverage,
  perPersonPerDay: b.perPersonPerDay,
  safety: b.safety?.status ?? b.safety,
  warnings: (b.warnings ?? []).length,
}));
const days = planFull.json?.days ?? [];
const meals = days.reduce((acc, d) => acc + (d.meals?.length ?? 0), 0);
console.log(`     дней: ${days.length}, приёмов пищи: ${meals}`);
if (days[0]?.meals?.[0]) {
  const m = days[0].meals[0];
  console.log(`     пример блюда: ${m.recipeTitleRu ?? m.titleRu ?? m.recipe?.titleRu} — ${JSON.stringify(m.nutrition ?? m.nutritionPerServing ?? {}).slice(0, 160)}`);
}
console.log(`     покрытие цели по калориям: ${planFull.json?.energyCoverage ?? 'нет'}, на человека в сутки: ${JSON.stringify(planFull.json?.perPersonPerDay ?? null)}`);
for (const warning of (planFull.json?.warnings ?? []).slice(0, 4)) {
  console.log(`     предупреждение: ${warning}`);
}

console.log('\n=== 5. Корзина и оптимизация покупки ===');
const basket = report('POST /baskets/recalc', await call('POST', '/baskets/recalc', {
  mealPlanId: planId,
  idempotencyKey: `smoke-basket-${stamp}`,
}), [201, 200], (b) => ({
  id: b.id,
  total: b.summary?.totalKopecks ?? b.totalKopecks,
  products: b.summary?.productsKopecks ?? b.productsKopecks,
  delivery: b.summary?.deliveryKopecks ?? b.deliveryKopecks,
  budget: b.summary?.budgetKopecks ?? b.budgetKopecks,
  feasible: b.isFeasible,
  withinBudget: b.withinBudget,
  optimalGuaranteed: b.optimalGuaranteed,
  demo: b.usesDemoCatalog,
  items: b.summary?.itemCount ?? b.items?.length,
  unmet: (b.unmetDemands ?? []).length,
  remediations: (b.remediations ?? []).length,
  stores: b.stores?.length,
}));
const basketId = basket.json?.id ?? null;
if (basketId) {
  const view = report('GET /baskets/:basketId', await call('GET', `/baskets/${basketId}`), [200], (b) => ({
    items: b.items?.length,
    totalKopecks: b.totalKopecks,
    status: b.status,
  }));
  const items = view.json?.items ?? [];
  console.log(`     позиции: ${items.length}, стоимость: ${rub(view.json?.totalKopecks ?? 0)} из ${rub(view.json?.budgetKopecks ?? 0)}`);
  for (const item of items.slice(0, 3)) {
    console.log(`     • ${item.titleRu} × ${item.packages} — ${rub(item.lineTotalKopecks)} [${item.retailerNameRu}${item.priceStale ? ', цена устарела' : ''}]`);
  }
  for (const store of view.json?.stores ?? []) {
    console.log(`     склад: ${store.retailerNameRu} — товары ${rub(store.subtotalKopecks)}, доставка ${rub(store.deliveryKopecks)}, мин. заказ ${store.minOrderKopecks === null ? 'нет' : rub(store.minOrderKopecks)}, выполнен: ${store.minOrderMet}`);
  }
  for (const unmet of view.json?.unmetDemands ?? []) {
    console.log(`     не покрыто: ${unmet.ingredientNameRu} на ${unmet.shortfallGrams} г`);
  }
  for (const rem of (view.json?.remediations ?? []).slice(0, 3)) {
    console.log(`     рекомендация: ${rem.messageRu ?? JSON.stringify(rem)}`);
  }
  report('GET /baskets/latest/:planId', await call('GET', `/baskets/latest/${planId}`), [200], (b) => ({ id: b.id, status: b.status }));
}

console.log('\n=== 6. Список покупок ===');
const lists = report('GET /shopping-lists', await call('GET', '/shopping-lists'), [200], (b) => ({ count: b.items?.length ?? (Array.isArray(b) ? b.length : 0) }));
const listArr = lists.json?.items ?? lists.json ?? [];
const listId = Array.isArray(listArr) && listArr.length > 0 ? listArr[0].id : null;
if (listId) {
  const view = report('GET /shopping-lists/:listId', await call('GET', `/shopping-lists/${listId}`), [200], (b) => ({
    groups: b.groups?.length,
    items: (b.groups ?? []).reduce((acc, g) => acc + (g.items?.length ?? 0), 0),
  }));
  const groups = view.json?.groups ?? [];
  for (const g of groups.slice(0, 4)) {
    console.log(`     ${g.retailerNameRu}: ${g.items?.length ?? 0} поз., ${rub(g.subtotalKopecks ?? 0)}, доставка ${rub(g.deliveryKopecks ?? 0)}`);
    for (const it of (g.items ?? []).slice(0, 3)) {
      console.log(`       - ${it.nameRu} ${it.quantityText}${it.priceKopecks ? ' (' + rub(it.priceKopecks * (it.packages ?? 1)) + ')' : ''}`);
    }
  }
  const firstItem = groups.flatMap((g) => g.items ?? [])[0];
  if (firstItem) {
    report('PATCH /shopping-lists/items/:itemId', await call('PATCH', `/shopping-lists/items/${firstItem.id}`, {
      isChecked: true,
      quantityPackages: 2,
    }), [200], (b) => ({ id: b.id, packages: b.packages }));
    report('GET /baskets/:id (после правки)', await call('GET', `/baskets/${basketId}`), [200], (b) => ({ status: b.status, total: b.totalKopecks }));
  }
  report('POST /shopping-lists/:listId/close', await call('POST', `/shopping-lists/${listId}/close`, { confirm: true }), [200, 201]);
}

console.log('\n=== 7. Магазины, Telegram, уведомления, админ ===');
report('GET /retailers', await call('GET', '/retailers'), [200], (b) => (b.retailers ?? b).map?.((r) => `${r.code}: adapter=${r.adapterConfigured ?? r.hasAdapter}, demo=${r.usesDemoCatalog ?? r.isDemo}`));
report('POST /retailers/sync (USER → 403)', await call('POST', '/retailers/sync', { retailerCode: retailerCodes[0] ?? 'magnit' }), [403], (b) => ({ code: b.error?.code ?? b.code, message: b.error?.messageRu ?? b.messageRu }));
report('POST /telegram/link-code', await call('POST', '/telegram/link-code', {}), [201, 200, 503], (b) => ({ code: b.code ? 'issued' : undefined, deepLink: b.deepLink, error: b.error?.code ?? b.code }));
report('GET /telegram/status', await call('GET', '/telegram/status'), [200], (b) => b);
report('GET /notifications', await call('GET', '/notifications'), [200], (b) => ({ count: Array.isArray(b) ? b.length : (b.items?.length ?? 0) }));
report('GET /admin/stats (USER → 403)', await call('GET', '/admin/stats'), [403], (b) => ({ code: b.error?.code ?? b.code }));
report('GET /auth/sessions', await call('GET', '/auth/sessions'), [200], (b) => ({ sessions: Array.isArray(b) ? b.length : (b.items?.length ?? b.sessions?.length ?? 0), current: Array.isArray(b) ? b.some((s) => s.current) : undefined }));
report('POST /auth/logout', await call('POST', '/auth/logout', {}), [200, 204]);
report('GET /plans/current (после logout → 401)', await call('GET', '/plans/current'), [401], (b) => ({ code: b.error?.code ?? b.code }));

console.log('');
if (failures === 0) {
  console.log('SMOKE PLAN: OK (0 unexpected statuses)');
} else {
  console.log(`SMOKE PLAN: FAIL (${failures} unexpected statuses)`);
  process.exit(1);
}
