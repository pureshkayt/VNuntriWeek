/**
 * Публичный фасад пакета `@nutriweek/api-client`.
 *
 * Быстрый старт:
 * ```ts
 * import { createApiClient, isApiError, describeError } from '@nutriweek/api-client';
 *
 * const api = createApiClient({ baseUrl: '/api/v1', credentials: 'include' });
 * const { user } = await api.auth.session();          // 401 -> ApiError('Сессия истекла…')
 * const plan = await api.plans.current();             // 404 -> ApiError('Активного рациона нет…')
 * ```
 */

export { ApiError, API_ERROR_CODES, describeError, fallbackMessage, isApiError } from './api-error.js';
export type { ApiErrorCode, ApiErrorBody } from './api-error.js';

export { HttpTransport, buildQuery, readCookie } from './http.js';
export type { FetchLike, HttpRequestInit, HttpResponseLike, RequestOptions, TransportOptions } from './http.js';

export * from './dto.js';

export { createApiClient } from './client.js';
export type { ApiClient, ApiClientOptions, RecalcBasketInput } from './client.js';

/** Относительный префикс: Next.js переписывает его на API через rewrite (см. apps/web/README.md). */
export const DEFAULT_API_BASE_PATH = '/api/v1';
