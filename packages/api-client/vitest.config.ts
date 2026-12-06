import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Тесты работают прямо с TypeScript-исходниками пакета и соседних пакетов,
 * чтобы `pnpm test` не зависел от порядка сборки. В рантайме подключается собранный dist.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@nutriweek/shared': fileURLToPath(new URL('../shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    globals: false,
  },
});
