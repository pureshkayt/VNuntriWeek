import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/** Unit-тесты бота: без Telegram и без API, транспорт подставляется подставным fetch. */
export default defineConfig({
  resolve: {
    alias: {
      '@nutriweek/shared/contracts': fileURLToPath(new URL('../../packages/shared/src/contracts/index.ts', import.meta.url)),
      '@nutriweek/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
