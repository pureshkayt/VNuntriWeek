import { assertDatabaseReachable, applyMigrations, ensureTestDatabase, truncateTestDatabase } from './helpers/db-admin.js';

/**
 * Готовит тестовую БД перед запуском интеграционных тестов:
 * 1) проверяет, что PostgreSQL доступен;
 * 2) создаёт nutriweek_test, если её нет;
 * 3) применяет закоммиченные миграции Prisma (`prisma migrate deploy`);
 * 4) очищает все таблицы тестовой БД (TRUNCATE ... CASCADE).
 *
 * Dev-БД nutriweek_dev в этом процессе не участвует: URL тестовой БД задан в helpers/test-env.ts.
 */
export default async function globalSetup(): Promise<void> {
  await assertDatabaseReachable();
  await ensureTestDatabase();
  applyMigrations();
  await truncateTestDatabase();
}
