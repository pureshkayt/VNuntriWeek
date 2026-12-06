import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/** unit-тесты API: без БД, работают с TypeScript-исходниками пакетов. */
export default defineConfig({
  resolve: {
    alias: {
      '@nutriweek/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
      '@nutriweek/domain': fileURLToPath(new URL('../../packages/domain/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
