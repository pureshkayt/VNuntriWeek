import { assertDatabaseReachable, applyMigrations, ensureTestDatabase, truncateTestDatabase } from './helpers/db-admin.js';

/**
 * Готовит тестовую БД перед запуском интеграционных тестов:
 * 1) создаёт nutriweek_test, если её нет (через служебную БД postgres — на свежем
 *    сервере, например в сервис-контейнере CI, тестовой БД ещё нет, и проверка
 *    доступности должна идти ПОСЛЕ создания);
 * 2) проверяет, что тестовая БД доступна;
 * 3) применяет закоммиченные миграции Prisma (`prisma migrate deploy`);
 * 4) очищает все таблицы тестовой БД (TRUNCATE ... CASCADE).
 *
 * Dev-БД nutriweek_dev в этом процессе не участвует: URL тестовой БД задан в helpers/test-env.ts.
 */
export default async function globalSetup(): Promise<void> {
  await ensureTestDatabase();
  await assertDatabaseReachable();
  applyMigrations();
  await truncateTestDatabase();
}
