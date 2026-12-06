import { expect, test } from '@playwright/test';

import { TEST_PASSWORD, registerThroughUi, uniqueEmail, waitForHydration } from './helpers';

/**
 * E2E: аутентификация через реальный UI и реальный API (веб проксирует /api/v1 в API).
 * Требуются запущенные apps/api (3001) и apps/web (3000).
 */

test('регистрация нового пользователя ведёт в онбординг', async ({ page }) => {
  await registerThroughUi(page, uniqueEmail('reg'));
  await expect(page.getByText('Шаг 1. Профиль')).toBeVisible({ timeout: 60_000 });
});

test('вход с неверным паролем показывает ошибку API, а не «успех»', async ({ page }) => {
  await page.goto('/login');
  await waitForHydration(page, 'input[name="email"]');
  await page.locator('input[name="email"]').fill(uniqueEmail('nouser'));
  await page.locator('input[name="password"]').fill('Wrong-Password-2026!');
  await page.getByRole('button', { name: 'Войти' }).click();

  // Ошибка должна быть показана текстом от API; редиркта в приложение не происходит.
  await expect(page.locator('text=/неверн|не найден|ошибк/i').first()).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/login/);
});

test('регистрация → вход → страница приложения доступна', async ({ page }) => {
  const email = uniqueEmail('flow');
  await registerThroughUi(page, email);

  // Выход из только что созданной сессии и повторный вход по куки-сессии.
  await page.goto('/login');
  await waitForHydration(page, 'input[name="email"]');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Войти' }).click();
  await expect(page).toHaveURL(/\/app/, { timeout: 60_000 });
});

test('неавторизованный доступ к /app/plan перенаправляет на вход', async ({ page }) => {
  await page.goto('/app/plan');
  await expect(page).toHaveURL(/\/login/, { timeout: 30_000 });
});
