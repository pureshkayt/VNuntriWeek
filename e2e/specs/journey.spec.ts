import { expect, test, type Page } from '@playwright/test';

import { registerThroughUi, uniqueEmail } from './helpers';

/**
 * E2E: полный пользовательский путь — регистрация через UI, онбординг через API
 * (тот же относительный /api/v1, что и у UI: веб проксирует его в API),
 * затем генерация плана, корзина и список покупок через UI.
 *
 * Онбординг через API выбран осознанно: 6 шагов мастера — отдельный сценарий
 * (проверяется в safety.spec), а здесь проверяется сквозной путь
 * «план → корзина → список» на реальных данных.
 */

/** Выполняет мутацию API из страницы (same-origin /api/v1, куки и CSRF автоматически). */
async function apiCall(page: Page, method: string, path: string, body?: unknown): Promise<unknown> {
  return page.evaluate(
    async ({ method, path, body }) => {
      const headers: Record<string, string> = { accept: 'application/json' };
      if (method !== 'GET') {
        const csrfRes = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
        const csrfJson = (await csrfRes.json()) as { token?: string; csrfToken?: string };
        const csrf = String(csrfJson.token ?? csrfJson.csrfToken ?? '');
        if (csrf) headers['x-csrf-token'] = csrf;
      }
      if (body !== undefined) headers['content-type'] = 'application/json;charset=utf-8';
      const res = await fetch('/api/v1' + path, {
        method,
        headers,
        credentials: 'include',
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return { raw: text, status: res.status };
      }
    },
    { method, path, body },
  );
}

test('полный путь: план → корзина → список покупок', async ({ page }) => {
  await registerThroughUi(page, uniqueEmail('journey'));

  // Онбординг через API (данные те же, что у смоук-скрипта).
  const equipment = (await apiCall(page, 'GET', '/reference/equipment')) as { code: string }[];
  const retailers = (await apiCall(page, 'GET', '/retailers')) as { retailers: { code: string }[] };
  const retailerCodes = retailers.retailers.map((r) => r.code);
  expect(retailerCodes.length).toBeGreaterThan(0);

  await apiCall(page, 'PUT', '/users/me/profile', {
    birthDate: '1990-05-14',
    sex: 'FEMALE',
    heightCm: 168,
    weightKg: 64.5,
    activityLevel: 'MODERATE',
    jobActivity: 'MIXED',
    trainingPerWeek: 3,
    trainingIntensity: 'MODERATE',
  });
  await apiCall(page, 'PUT', '/users/me/preferences', {
    goals: ['BALANCED'],
    cuisines: ['HOME'],
    spiceLevel: 1,
    varietyLevel: 3,
    maxCookMinutesPerMeal: 90,
    maxCookMinutesPerDay: 300,
    complexityAllowance: ['EASY', 'MEDIUM'],
    maxRepeatSameRecipePerWeek: 2,
  });
  await apiCall(page, 'PUT', '/users/me/restrictions', { allergenIds: [], restrictionCodes: [], personalExclusions: [] });
  await apiCall(page, 'PUT', '/users/me/organization', {
    householdSize: 2,
    mealsPerDay: 3,
    useBreakfast: true,
    useLunch: true,
    useDinner: true,
    useSnacks: true,
    batchCooking: true,
    equipmentCodes: equipment.map((e) => e.code),
  });
  await apiCall(page, 'PUT', '/users/me/budget-retailers', {
    weeklyBudgetKopecks: 600000,
    retailerCodes,
    city: 'Барнаул',
    allowMultiStore: true,
    includeDeliveryInBudget: true,
    pantryItems: [],
  });
  await apiCall(page, 'POST', '/users/me/onboarding/complete', { confirm: true });

  // Генерация плана через UI.
  await page.goto('/app/plan');
  await expect(page.getByRole('heading', { name: 'План питания' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Собрать план' }).click();

  // План должен отрисовать дни и приёмы пищи (сервер вернул 201 с данными).
  await expect(page.getByText(/День 1/i).first()).toBeVisible({ timeout: 90_000 });

  // Корзина: после генерации плана доступна пересчёт и итоги.
  await page.goto('/app/basket');
  await expect(page.getByRole('heading', { name: /Корзина/i }).first()).toBeVisible({ timeout: 30_000 });
  // Заголовок рисуется из SSR до загрузки плана, поэтому кнопка пересчёта появляется позже:
  // ждём её появления (а не проверяем count() мгновенно — иначе гонка с planQuery).
  const recalc = page.getByRole('button', { name: /Пересчитать корзину/ });
  await expect(recalc.first()).toBeVisible({ timeout: 30_000 });
  await recalc.first().click();
  // Итоговая сумма в рублях должна появиться (формат ru-RU с ₽).
  await expect(page.getByText(/₽/).first()).toBeVisible({ timeout: 90_000 });

  // Список покупок: группы по сетям.
  await page.goto('/app/shopping-list');
  await expect(page.getByRole('heading', { name: /Список покупок|Покупки/i }).first()).toBeVisible({ timeout: 30_000 });
});
