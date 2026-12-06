/**
 * Транспорт клиента: сборка URL, CSRF, разбор тела ответа в DTO или в ApiError.
 *
 * Как устроена защита, которую клиент обязан соблюдать:
 *  - сессия — cookie `nw_session` (HttpOnly), CSRF-токен — cookie `nw_csrf` (доступен скриптам)
 *    и заголовок `x-csrf-token` (apps/api/src/common/auth/csrf.guard.ts);
 *  - CsrfGuard проверяет заголовок только для небезопасных методов и только когда есть cookie сессии;
 *  - ожидаемое значение хранится в сессии на сервере, а POST /auth/login и POST /auth/register
 *    перевыпускают cookie `nw_csrf`. Поэтому токен, полученный до входа, после входа недействителен:
 *    клиент перечитывает токен после login/register/logout и один раз повторяет запрос при 403.
 */

import { SESSION } from '@nutriweek/shared';
import { ApiError, API_ERROR_CODES, fallbackMessage, type ApiErrorCode } from './api-error.js';

export interface HttpResponseLike {
  readonly status: number;
  readonly ok: boolean;
  readonly headers: { get(name: string): string | null };
  text(): Promise<string>;
}

export interface HttpRequestInit {
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body?: string;
  readonly credentials: 'include' | 'same-origin' | 'omit';
}

export type FetchLike = (url: string, init: HttpRequestInit) => Promise<HttpResponseLike>;

export interface TransportOptions {
  /** Базовый префикс API, например `/api/v1` или `http://localhost:4000/api/v1`. */
  baseUrl: string;
  /** Инжецируемый fetch: подменяется в тестах и в Next.js (если нужен свой агент). */
  fetch?: FetchLike;
  credentials?: 'include' | 'same-origin' | 'omit';
  /** Источник CSRF-токена. Если не задан — читается cookie `nw_csrf`, при необходимости GET /auth/csrf. */
  getCsrfToken?: () => string | null | Promise<string | null>;
  /** Дополнительные заголовки каждого запроса (например пересылка cookie на сервере Next.js). */
  headers?: Record<string, string> | (() => Record<string, string>);
  /** Вызывается при каждой нормализованной ошибке — удобно для логов и инвалидации кэша. */
  onError?: (error: ApiError) => void;
}

const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export interface RequestOptions {
  query?: Record<string, unknown> | undefined;
  body?: unknown;
  /** Отключает автодобавление CSRF-заголовка (для маршрутов без сессии). */
  skipCsrf?: boolean;
}

export class HttpTransport {
  readonly baseUrl: string;
  private readonly doFetch: FetchLike;
  private readonly credentials: 'include' | 'same-origin' | 'omit';
  private readonly getCsrfToken: (() => string | null | Promise<string | null>) | null;
  private readonly extraHeaders: Record<string, string> | (() => Record<string, string>) | undefined;
  private readonly onError: ((error: ApiError) => void) | undefined;
  private csrfCache: string | null = null;

  constructor(options: TransportOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.doFetch =
      options.fetch ??
      ((url, init) => globalThis.fetch(url, init) as unknown as Promise<HttpResponseLike>);
    this.credentials = options.credentials ?? 'include';
    this.getCsrfToken = options.getCsrfToken ?? null;
    this.extraHeaders = options.headers;
    this.onError = options.onError;
  }

  /** Токен больше нельзя использовать: его перевыпустил вход/выход. */
  invalidateCsrf(): void {
    this.csrfCache = null;
  }

  buildUrl(path: string, query?: Record<string, unknown>): string {
    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const search = buildQuery(query);
    return search ? `${url}?${search}` : url;
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const needsCsrf = !SAFE_METHODS.has(method) && !options.skipCsrf;
    const first = await this.send<T>(method, path, options, needsCsrf);

    // Повтор возможен только один раз и только при провале CSRF-проверки.
    if (first.error?.isCsrfProblem) {
      this.invalidateCsrf();
      const retry = await this.send<T>(method, path, options, needsCsrf, true);
      if (retry.error) throw retry.error;
      return retry.value;
    }

    if (first.error) throw first.error;
    return first.value;
  }

  private async send<T>(
    method: string,
    path: string,
    options: RequestOptions,
    needsCsrf: boolean,
    isRetry = false,
  ): Promise<{ value: T; error: ApiError | null }> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      ...staticHeaders(this.extraHeaders),
    };

    let body: string | undefined;
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    if (needsCsrf) {
      const token = await this.resolveCsrfToken();
      if (token) headers[SESSION.csrfHeaderName] = token;
    }

    let response: HttpResponseLike;
    try {
      response = await this.doFetch(this.buildUrl(path, options.query), {
        method,
        headers,
        ...(body === undefined ? {} : { body }),
        credentials: this.credentials,
      });
    } catch (cause) {
      const error = new ApiError({
        code: 'NETWORK_ERROR',
        message: fallbackMessage('NETWORK_ERROR'),
        status: 0,
        details: cause instanceof Error ? cause.message : String(cause),
      });
      this.onError?.(error);
      return { value: undefined as T, error };
    }

    const parsed = await readBody(response);
    const requestId =
      pickRequestId(parsed.json) ?? response.headers.get(REQUEST_ID_HEADER) ?? response.headers.get('x-request-id');

    if (!response.ok) {
      const error = toApiError({
        status: response.status,
        json: parsed.json,
        rawText: parsed.text,
        requestId,
      });
      if (!isRetry && error.isCsrfProblem) {
        // Вызовущий код решит, повторять ли; здесь только помечаем ошибку.
        return { value: undefined as T, error };
      }
      this.onError?.(error);
      return { value: undefined as T, error };
    }

    if (parsed.json === null) {
      if (parsed.text.length > 0) {
        const error = new ApiError({
          code: 'RESPONSE_ERROR',
          message: fallbackMessage('RESPONSE_ERROR'),
          status: response.status,
          details: truncate(parsed.text),
          requestId,
        });
        this.onError?.(error);
        return { value: undefined as T, error };
      }
      return { value: null as T, error: null };
    }

    return { value: parsed.json as T, error: null };
  }

  private async resolveCsrfToken(): Promise<string | null> {
    if (this.getCsrfToken) {
      const injected = await this.getCsrfToken();
      if (injected) return injected;
    }

    const fromCookie = readCookie(SESSION.csrfCookieName);
    if (fromCookie) {
      this.csrfCache = fromCookie;
      return fromCookie;
    }

    if (this.csrfCache) return this.csrfCache;

    const response = await this.raw<unknown>('GET', '/auth/csrf');
    const token = (response as { csrfToken?: unknown })?.csrfToken;
    if (typeof token !== 'string' || token.length === 0) return null;
    this.csrfCache = token;
    return token;
  }

  /** Запрос без разбора ошибки в ApiError (используется для GET /auth/csrf). */
  private async raw<T>(method: string, path: string): Promise<T> {
    const headers: Record<string, string> = {
      accept: 'application/json',
      ...staticHeaders(this.extraHeaders),
    };
    const response = await this.doFetch(this.buildUrl(path), {
      method,
      headers,
      credentials: this.credentials,
    });
    const parsed = await readBody(response);
    if (!response.ok) {
      throw toApiError({
        status: response.status,
        json: parsed.json,
        rawText: parsed.text,
        requestId: pickRequestId(parsed.json),
      });
    }
    return (parsed.json ?? null) as T;
  }
}

// ───────────────────────── helpers ─────────────────────────

function normalizeBaseUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : '/api/v1';
}

function staticHeaders(
  headers: Record<string, string> | (() => Record<string, string>) | undefined,
): Record<string, string> {
  if (!headers) return {};
  return typeof headers === 'function' ? headers() : headers;
}

/**
 * query-параметры: `undefined`, `null` и пустая строка пропускаются; массивы кодируются
 * в форме `key[]=a&key[]=b` — сервер (express qs + zod) иначе видит строку и отклоняет запрос
 * с ошибкой схемы «expected array, received string». boolean и number сериализуются как есть.
 */
export function buildQuery(query?: Record<string, unknown>): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item === undefined || item === null || item === '') continue;
        params.append(`${key}[]`, String(item));
      }
      continue;
    }
    params.append(key, String(value));
  }
  return params.toString();
}

async function readBody(response: HttpResponseLike): Promise<{ text: string; json: unknown | null }> {
  const text = await response.text();
  if (text.trim().length === 0) return { text, json: null };
  try {
    return { text, json: JSON.parse(text) as unknown };
  } catch {
    return { text, json: null };
  }
}

function pickRequestId(json: unknown | null): string | null {
  const error = (json as { error?: { requestId?: unknown } } | null)?.error;
  if (typeof error?.requestId === 'string' && error.requestId.length > 0) return error.requestId;
  return null;
}

function toApiError(input: {
  status: number;
  json: unknown | null;
  rawText: string;
  requestId: string | null;
}): ApiError {
  const body = (input.json as { error?: unknown } | null)?.error as
    | { code?: unknown; message?: unknown; details?: unknown; requestId?: unknown }
    | undefined;

  const code = normalizeCode(body?.code, input.status);
  const message =
    typeof body?.message === 'string' && body.message.trim().length > 0
      ? body.message
      : fallbackMessage(code);

  // Если сервер не вернул структурированную ошибку, в details кладём обрезанный исходный текст:
  // UI честно покажет, что ответ не похож на JSON, вместо выдуманного сообщения.
  const details = body?.details ?? (input.rawText.trim().length > 0 ? truncate(input.rawText) : undefined);

  return new ApiError({
    code,
    message,
    status: input.status,
    details,
    requestId: input.requestId,
    fromServer: Boolean(body),
  });
}

function normalizeCode(code: unknown, status: number): ApiErrorCode {
  if (typeof code === 'string' && (API_ERROR_CODES as readonly string[]).includes(code)) {
    return code as ApiErrorCode;
  }
  return statusToCode(status);
}

function statusToCode(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return 'VALIDATION_ERROR';
    case 401:
      return 'UNAUTHORIZED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 412:
      return 'PRECONDITION_FAILED';
    case 422:
      return 'VALIDATION_ERROR';
    case 429:
      return 'RATE_LIMITED';
    case 503:
      return 'INTEGRATION_UNAVAILABLE';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'RESPONSE_ERROR';
  }
}

function truncate(text: string): string {
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

/** Чтение cookie из document.cookie (в браузере cookie `nw_csrf` не HttpOnly). */
export function readCookie(name: string): string | null {
  const jar = typeof document === 'undefined' ? '' : document.cookie;
  if (!jar) return null;
  for (const part of jar.split(';')) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName !== name) continue;
    const value = rest.join('=');
    if (value.length === 0) return null;
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}
