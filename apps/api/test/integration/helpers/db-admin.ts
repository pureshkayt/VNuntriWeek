import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

import { TEST_DATABASE_URL, maintenanceUrl } from './test-env.js';

/** Корень пакета apps/api (этот файл лежит в apps/api/test/integration/helpers). */
export const API_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

const MIGRATIONS_TABLE = '_prisma_migrations';

/** Таблицы схемы public, кроме служебной таблицы миграций. */
export async function listAppTables(): Promise<string[]> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  try {
    await client.connect();
    const result = await client.query(
      `select tablename from pg_catalog.pg_tables where schemaname = 'public' and tablename <> $1 order by tablename`,
      [MIGRATIONS_TABLE],
    );
    return result.rows.map((row: { tablename: string }) => row.tablename);
  } finally {
    await client.end();
  }
}

/** Создаёт nutriweek_test, если её нет. Dev-БД nutriweek_dev не затрагивается. */
export async function ensureTestDatabase(): Promise<void> {
  const dbName = new URL(TEST_DATABASE_URL).pathname.slice(1);
  const client = new pg.Client({ connectionString: maintenanceUrl() });
  try {
    await client.connect();
    const found = await client.query('select 1 from pg_catalog.pg_database where datname = $1', [dbName]);
    if (found.rowCount === 0) {
      // Имя БД не берётся из пользовательского ввода: это константа теста.
      await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
      console.log(`[integration] создана тестовая БД ${dbName}`);
    }
  } finally {
    await client.end();
  }
}

/**
 * Применяет миграции Prisma к тестовой БД.
 * Используется `prisma migrate deploy` (уже закоммиченные миграции), а не `db push`:
 * схема теста обязана совпадать со схемой продакшена, а не «как получилось из schema.prisma».
 */
export function applyMigrations(): void {
  const prismaCli = path.join(API_ROOT, 'node_modules', 'prisma', 'build', 'index.js');
  const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    throw new Error(
      `[integration] prisma migrate deploy завершился с кодом ${result.status ?? 'null'}: ${result.error?.message ?? 'см. вывод выше'}`,
    );
  }
}

/** Полная очистка тестовой БД (TRUNCATE ... CASCADE) — nothing carries over between files. */
export async function truncateTestDatabase(): Promise<void> {
  const tables = await listAppTables();
  if (tables.length === 0) return;
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  try {
    await client.connect();
    const quoted = tables.map((table) => `"${table.replace(/"/g, '')}"`).join(', ');
    await client.query(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
  } finally {
    await client.end();
  }
}

/** Быстрая проверка доступности тестовой БД с понятной ошибкой для запускающего тесты. */
export async function assertDatabaseReachable(): Promise<void> {
  const client = new pg.Client({ connectionString: TEST_DATABASE_URL, connectionTimeoutMillis: 5000 });
  try {
    await client.connect();
    await client.query('select 1');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `[integration] тестовая БД недоступна (${TEST_DATABASE_URL}): ${message}. ` +
        'Запустите PostgreSQL 17 локально или задайте TEST_DATABASE_URL.',
    );
  } finally {
    await client.end();
  }
}
