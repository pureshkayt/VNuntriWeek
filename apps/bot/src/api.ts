import { apiErrorSchema } from '@nutriweek/shared/contracts';

/**
 * HTTP-клиент бота к NutriWeek API.
 *
 * Используются только реально существующие внутренние эндпоинты
 * (apps/api/src/modules/telegram/telegram.controller.ts):
 *   POST /telegram/internal/link
 *   GET  /telegram/internal/by-telegram/:telegramUserId
 * Оба требуют заголовок x-internal-token, сверяемый с INTERNAL_API_TOKEN на стороне API.
 * Клиент ничего не додумывает и не возвращает «демо-данных»: неудача всегда
 * возвращается как ApiFailure с кодом ошибки API.
 */

/** Коды, которые возвращает API (apps/api/src/common/errors/app-error.ts). */
export const API_ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'PRECONDITION_FAILED',
  'RATE_LIMITED',
  'SAFETY_BLOCKED',
  'INTEGRATION_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** Плюс коды, которые возникают на стороне бота, а не API. */
export type BotApiErrorCode = ApiErrorCode | 'NETWORK_ERROR' | 'NETWORK_TIMEOUT' | 'UNEXPECTED_RESPONSE';

export interface ApiFailure {
  ok: false;
  /** HTTP-статус API либо null, если запрос до API не дошёл. */
  readonly status: number | null;
  readonly code: BotApiErrorCode;
  readonly message: string;
  readonly details?: unknown;
}

export interface ApiSuccess<T> {
  ok: true;
  readonly status: number;
  readonly data: T;
}

export type ApiCallResult<T> = ApiSuccess<T> | ApiFailure;

export interface LinkRequest {
  telegramUserId: string;
  code: string;
  botUsername: string;
}

/** Ответ POST /telegram/internal/link (telegram.service.ts → link()). */
export interface LinkResponse {
  readonly linked: true;
  readonly userId: string;
  readonly telegramUserId: string;
}

/** Ответ GET /telegram/internal/by-telegram/:telegramUserId (lookupByTelegram()). */
export interface LookupResponse {
  readonly linked: boolean;
  readonly userId: string | null;
}

export interface TelegramApi {
  link(request: LinkRequest): Promise<ApiCallResult<LinkResponse>>;
  lookupByTelegram(telegramUserId: string): Promise<ApiCallResult<LookupResponse>>;
}

export interface TelegramApiOptions {
  baseUrl: string;
  internalApiToken: string | null;
  timeoutMs: number;
  /** Подменяемый транспорт — нужен тестам; по умолчанию глобальный fetch. */
  fetch?: typeof globalThis.fetch;
}

const TELEGRAM_USER_ID_PATTERN = /^\d{1,20}$/;

const STATUS_TO_CODE: Record<number, ApiErrorCode> = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  412: 'PRECONDITION_FAILED',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  503: 'INTEGRATION_UNAVAILABLE',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLinkResponse(value: unknown): value is LinkResponse {
  if (!isRecord(value)) return false;
  return value.linked === true && typeof value.userId === 'string' && typeof value.telegramUserId === 'string';
}

function isLookupResponse(value: unknown): value is LookupResponse {
  if (!isRecord(value)) return false;
  if (typeof value.linked !== 'boolean') return false;
  return value.userId === null || typeof value.userId === 'string';
}

function joinUrl(baseUrl: string, path: string): string {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(path, base).toString();
}

/** Приводит строку из тела ошибки к известному коду; неизвестный код — INTERNAL_ERROR. */
function asApiErrorCode(value: string): ApiErrorCode {
  for (const candidate of API_ERROR_CODES) {
    if (candidate === value) return candidate;
  }
  return 'INTERNAL_ERROR';
}

/** Разбирает тело ошибки вида {error:{code,message,details}} из контракта @nutriweek/shared. */
function normalizeFailure(status: number, rawBody: string): ApiFailure {
  let body: unknown = null;
  try {
    body = JSON.parse(rawBody);
  } catch {
    body = null;
  }

  if (body !== null) {
    const parsed = apiErrorSchema.safeParse(body);
    if (parsed.success) {
      const failure: ApiFailure = {
        ok: false,
        status,
        code: asApiErrorCode(parsed.data.error.code),
        message: parsed.data.error.message,
      };
      return parsed.data.error.details === undefined ? failure : { ...failure, details: parsed.data.error.details };
    }
  }

  const code = STATUS_TO_CODE[status] ?? 'INTERNAL_ERROR';
  return {
    ok: false,
    status,
    code,
    message: `Сервис ответил HTTP ${status} без корректного описания ошибки.`,
  };
}

export function createTelegramApi(options: TelegramApiOptions): TelegramApi {
  const fetchImpl = options.fetch ?? globalThis.fetch;

  async function call<T>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: string },
    validate: (value: unknown) => value is T,
  ): Promise<ApiCallResult<T>> {
    const headers: Record<string, string> = { accept: 'application/json' };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    if (options.internalApiToken !== null) headers['x-internal-token'] = options.internalApiToken;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    try {
      const response = await fetchImpl(joinUrl(options.baseUrl, path), {
        method: init.method,
        headers,
        ...(init.body === undefined ? {} : { body: init.body }),
        signal: controller.signal,
      });

      const text = await response.text();

      if (!response.ok) return normalizeFailure(response.status, text);

      let payload: unknown = null;
      try {
        payload = JSON.parse(text);
      } catch {
        return {
          ok: false,
          status: response.status,
          code: 'UNEXPECTED_RESPONSE',
          message: `API вернул не-JSON ответ (HTTP ${response.status}).`,
        };
      }

      if (!validate(payload)) {
        return {
          ok: false,
          status: response.status,
          code: 'UNEXPECTED_RESPONSE',
          message: `API вернул неожиданную структуру ответа (HTTP ${response.status}).`,
        };
      }

      return { ok: true, status: response.status, data: payload };
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        return {
          ok: false,
          status: null,
          code: 'NETWORK_TIMEOUT',
          message: `Запрос к API не завершился за ${options.timeoutMs} мс.`,
        };
      }
      return {
        ok: false,
        status: null,
        code: 'NETWORK_ERROR',
        message: `Запрос к API не выполнен: ${error instanceof Error ? error.message : String(error)}`,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    link(request: LinkRequest): Promise<ApiCallResult<LinkResponse>> {
      if (!TELEGRAM_USER_ID_PATTERN.test(request.telegramUserId)) {
        return Promise.resolve({
          ok: false,
          status: null,
          code: 'VALIDATION_ERROR',
          message: 'Идентификатор Telegram должен быть числом до 20 знаков.',
        });
      }
      if (request.code.trim().length === 0) {
        return Promise.resolve({
          ok: false,
          status: null,
          code: 'VALIDATION_ERROR',
          message: 'Не передан код привязки.',
        });
      }

      const body = JSON.stringify({
        telegramUserId: request.telegramUserId,
        code: request.code,
        botUsername: request.botUsername,
      });
      return call('telegram/internal/link', { method: 'POST', body }, isLinkResponse);
    },

    lookupByTelegram(telegramUserId: string): Promise<ApiCallResult<LookupResponse>> {
      if (!TELEGRAM_USER_ID_PATTERN.test(telegramUserId)) {
        return Promise.resolve({
          ok: false,
          status: null,
          code: 'VALIDATION_ERROR',
          message: 'Идентификатор Telegram должен быть числом до 20 знаков.',
        });
      }
      return call(`telegram/internal/by-telegram/${encodeURIComponent(telegramUserId)}`, { method: 'GET' }, isLookupResponse);
    },
  };
}
