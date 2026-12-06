/**
 * Явное окружение интеграционных тестов.
 *
 * Интеграционные тесты НЕ читают .env разработчика: все переменные, от которых зависит
 * поведение API (База данных, секрет сессий, лимиты, уровень логов), задаются здесь.
 * Единственный вход снаружи — TEST_DATABASE_URL (нужен, если тестовая БД лежит не на localhost).
 */

/** Тестовая БД. Отдельная от dev-БД nutriweek_dev — она никогда не используется тестами. */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://nutriweek:nutriweek_dev_pw@127.0.0.1:5432/nutriweek_test';

/** URL служебной БД postgres того же сервера — нужен, чтобы создать nutriweek_test, если её нет. */
export function maintenanceUrl(url: string = TEST_DATABASE_URL): string {
  const parsed = new URL(url);
  parsed.pathname = '/postgres';
  return parsed.toString();
}

/** Порт не используется (supertest поднимает сервер на ephemeral-порту), но обязателен для схемы env. */
export const TEST_API_PORT = 3199;

export const TEST_SESSION_SECRET = 'nutriweek-integration-test-session-secret-2026';

/**
 * Полный набор переменных окружения теста. Значения — строки, как в process.env,
 * чтобы их пропускала та же zod-схема envSchema, что и реальное приложение.
 */
export function testEnvRecord(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    NODE_ENV: 'test',
    APP_NAME: 'NutriWeek API (integration tests)',
    API_HOST: '127.0.0.1',
    API_PORT: String(TEST_API_PORT),
    API_PUBLIC_URL: `http://127.0.0.1:${TEST_API_PORT}`,
    CORS_ORIGINS: `http://127.0.0.1:${TEST_API_PORT}`,
    WEB_ORIGIN: `http://127.0.0.1:${TEST_API_PORT}`,

    DATABASE_URL: TEST_DATABASE_URL,
    TEST_DATABASE_URL,
    DATABASE_CONNECTION_LIMIT: '5',
    DATABASE_SSL: 'false',

    SESSION_SECRET: TEST_SESSION_SECRET,
    COOKIE_SECURE: 'false',
    TRUST_PROXY: 'false',

    // Лимит частоты по умолчанию выключен: в tests один IP (127.0.0.1) и один процесс,
    // иначе тесты мешают друг другу. Тест лимита включает его явно (guards.test.ts).
    RATE_LIMIT_ENABLED: 'false',
    LOG_LEVEL: 'error',

    ALLOW_DEMO_CATALOG: 'true',
    RETAILER_SYNC_ENABLED: 'false',
    BACKGROUND_WORKER_ENABLED: 'false',

    // SMTP не настроен намеренно: /auth/password/reset обязан вернуть 404, а не имитировать отправку.
    ...overrides,
  };
}
