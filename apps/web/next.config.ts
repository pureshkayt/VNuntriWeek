import type { NextConfig } from 'next';

/**
 * Как веб попадает в API (единственный способ — прокси через Next.js rewrite):
 *
 *   браузер -> http://localhost:3000/api/v1/<путь>  ->  API_ORIGIN/api/v1/<путь>
 *
 * Клиентский baseUrl всегда относительный (`/api/v1`), поэтому cookie сессии (`nw_session`)
 * и CSRF-cookie (`nw_csrf`) остаются first-party: SameSite=Lax работает, CORS не нужен.
 * Серверные компоненты ходят в API напрямую по `API_INTERNAL_ORIGIN` (см. src/lib/server-api.ts),
 * пересылая входящий cookie заголовок.
 */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://127.0.0.1:3001';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Пакеты монорепо отдают TypeScript-исходники (exports.types -> src), их JS компилирует SWC Next.
  transpilePackages: ['@nutriweek/api-client', '@nutriweek/shared'],
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${API_ORIGIN}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
