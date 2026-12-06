import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Интеграционные тесты API: реальное Nest-приложение + реальная PostgreSQL (nutriweek_test).
 * unit-тесты (src под каталогом src/, файлы *.test.ts) этим конфигом не запускаются.
 *
 * Про singleThread. В Vitest 5 options пула больше не лежат в `poolOptions.tasks`:
 * в vitest 5.1.2 нет ни `poolOptions`, ни флага `singleThread` (проверено по d.ts пакета).
 * Эквивалент «всё в одном процессе и последовательно» здесь:
 *   pool: 'forks' + fileParallelism: false (+ maxWorkers: 1) — файлы идут один за другим,
 *   что и нужно, потому что все они работают с одной тестовой БД.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@nutriweek/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
      '@nutriweek/domain': fileURLToPath(new URL('../../packages/domain/src/index.ts', import.meta.url)),
    },
  },
  test: {
    name: 'api-integration',
    include: ['test/integration/**/*.test.ts'],
    environment: 'node',
    pool: 'forks',
    fileParallelism: false,
    maxWorkers: 1,
    globalSetup: ['./test/integration/global-setup.ts'],
    hookTimeout: 30_000,
    testTimeout: 30_000,
  },
});
