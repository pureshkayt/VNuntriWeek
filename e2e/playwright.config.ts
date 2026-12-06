import { defineConfig, devices } from '@playwright/test';

/**
 * E2E NutriWeek: браузерные сценарии против реального стека.
 *
 * Требуется запущенный:
 *   - API:      http://127.0.0.1:3001  (apps/api, pnpm dev)
 *   - веб:      http://127.0.0.1:3000  (apps/web, pnpm dev)
 *
 * Веб проксирует /api/v1/* в API (next.config.ts rewrite), поэтому браузер
 * работает с одним origin и cookie first-party — как в production.
 * Тесты используют уникальные e-mail (timestamp), не зависят от состояния БД.
 */
export default defineConfig({
  testDir: './specs',
  // Dev-режим Next.js компилирует маршруты по первому запросу: первая навигация
  // может занимать десятки секунд. 120 с покрывают компиляцию + действия теста.
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_WEB_BASE ?? 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
});
