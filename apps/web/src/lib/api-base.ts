/**
 * Путь проксирования выбран один: Next.js rewrite `/api/v1/* -> API_ORIGIN/api/v1/*`
 * (см. next.config.ts). Браузер всегда использует относительный путь, поэтому
 * cookie `nw_session` и `nw_csrf` остаются first-party.
 */
export const API_PATH = process.env.NEXT_PUBLIC_API_BASE_PATH ?? '/api/v1';

/** Внутренний адрес API для серверных компонентов Next (пересылается cookie браузера). */
export const API_INTERNAL_BASE = process.env.API_INTERNAL_BASE_URL ?? 'http://127.0.0.1:3001/api/v1';

export const APP_LOCALE = 'ru-RU';
