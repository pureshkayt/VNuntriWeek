import { expect, type Page } from '@playwright/test';

/**
 * Dev-режим Next.js: HTML появляется раньше гидрации React. controlled-инпуты,
 * заполненные до гидрации, затираются при hydration (состояние ещё пустое), и
 * тест получает пустую форму. Проба ниже заполняет поле и требует, чтобы значение
 * удержалось — это возможно только когда React-состояние уже живо.
 */
export async function waitForHydration(page: Page, probeSelector: string): Promise<void> {
  const input = page.locator(probeSelector).first();
  await expect
    .poll(async () => {
      await input.fill('hydration-probe');
      return input.inputValue();
    }, { timeout: 90_000, intervals: [750] })
    .toBe('hydration-probe');
  await input.fill('');
}

/** Уникальный e-mail для теста: без коллизий между прогонами. */
export function uniqueEmail(prefix: string): string {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 100000)}@e2e.test`;
}

export const TEST_PASSWORD = 'E2E-Passw0rd-2026!';

/** Регистрация через UI до состояния «онбординг открыт». */
export async function registerThroughUi(page: Page, email: string): Promise<void> {
  await page.goto('/register');
  await waitForHydration(page, 'input[name="displayName"]');
  await page.locator('input[name="displayName"]').fill('Ева E2E');
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(TEST_PASSWORD);
  await page.locator('input[name="passwordConfirm"]').fill(TEST_PASSWORD);
  await page.locator('input[type="checkbox"]').check();
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
}
