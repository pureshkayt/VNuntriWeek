import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Тесты работают напрямую с TypeScript-исходниками соседнего пакета,
 * чтобы `pnpm test` не зависел от порядка сборки. В рантайме API подключает собранный dist.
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
