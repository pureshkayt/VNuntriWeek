import { expect, test } from '@playwright/test';

import { registerThroughUi, uniqueEmail, waitForHydration } from './helpers';

/**
 * E2E: правило безопасности «несовершеннолетний» блокирует расчёт нормы (SAFETY_BLOCKED).
 * Это ключевой медицинский инвариант продукта: приложение не назначает дефицит/профицит
 * и не считает рацион для лиц младше 18 лет.
 */

async function fillProfileBasics(
  page: import('@playwright/test').Page,
  yearsOld: number,
  heightCm: string,
  weightKg?: string,
  activityLevel?: string,
): Promise<void> {
  const birthDate = new Date();
  birthDate.setFullYear(birthDate.getFullYear() - yearsOld);
  const iso = birthDate.toISOString().slice(0, 10);

  await page.locator('input[type="date"]').fill(iso);
  // Значение select — код enum ('FEMALE'), подпись Options строится через labelOf.
  await page.locator('select').first().selectOption('FEMALE');
  // Селекты формы идут в порядке: Пол, Бытовая активность, Активность на работе, Интенсивность.
  if (activityLevel !== undefined) {
    await page.locator('select').nth(1).selectOption(activityLevel);
  }
  await page.locator('input[inputmode="decimal"], input[type="number"]').first().fill(heightCm);
  if (weightKg !== undefined) {
    await page.locator('input[inputmode="decimal"], input[type="number"]').nth(1).fill(weightKg);
  }
}

test('подросток 15 лет: расчёт нормы блокируется правилом безопасности', async ({ page }) => {
  await registerThroughUi(page, uniqueEmail('minor'));

  // Шаг 1: дата рождения — 15 лет назад (совершеннолетие по SAFETY_LIMITS.adultMinAgeYears = 18).
  // Блокировка срабатывает по возрасту независимо от активности.
  await fillProfileBasics(page, 15, '165');

  await page.getByRole('button', { name: /Рассчитать нормы/ }).click();

  // Ожидаем честную блокировку: сервер не выдаёт числа рациона, а UI показывает причину.
  await expect(page.getByText('Расчёт заблокирован правилом безопасности')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/возраст|совершеннолет|18/).first()).toBeVisible();
});

test('взрослый 36 лет: расчёт нормы проходит и показывает BMR/TDEE', async ({ page }) => {
  await registerThroughUi(page, uniqueEmail('adult'));

  // MODERATE-активность: при дефолтной «Минимальной» TDEE (≈1551) ниже безопасного минимума
  // 1600 ккал и расчёт правомерно блокируется; здесь проверяем путь «расчёт проходит».
  await fillProfileBasics(page, 36, '168', '64', 'MODERATE');

  await page.getByRole('button', { name: /Рассчитать нормы/ }).click();

  // Числа расчёта должны появиться (без блокировки).
  await expect(page.getByText('Базовый обмен (BMR)')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Расход с активностью (TDEE)')).toBeVisible();
  await expect(page.getByText('Расчёт заблокирован')).toHaveCount(0);
});
