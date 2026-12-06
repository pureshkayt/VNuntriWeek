/**
 * Нормализация ошибок NutriWeek API.
 *
 * Сервер всегда отвечает телом `{ error: { code, message, details?, requestId? } }`
 * (apps/api/src/common/http/api-exception.filter.ts). Клиент превращает любой
 * неудачный ответ в один класс `ApiError` с русским сообщением, чтобы UI мог
 * показывать причину пользователю, а не «Request failed with status code 409».
 */

/** Коды ошибок сервера (apps/api/src/common/errors/app-error.ts) плюс клиентические. */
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
  // Клинические (клиентские) коды: их сервер не возвращает.
  'NETWORK_ERROR',
  'RESPONSE_ERROR',
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  details?: unknown;
  requestId?: string;
}

/** Сообщения по умолчанию, если сервер почему-то не прислал текст. */
const FALLBACK_MESSAGES: Record<ApiErrorCode, string> = {
  VALIDATION_ERROR: 'Проверьте введённые данные: часть полей заполнена неверно.',
  UNAUTHORIZED: 'Нужно войти: сессия отсутствует, истекла или отозвана.',
  FORBIDDEN: 'Действие запрещено: не хватает прав либо не пройдена проверка защиты.',
  NOT_FOUND: 'Нужные данные не найдены.',
  CONFLICT: 'Действие противоречит текущему состоянию данных.',
  PRECONDITION_FAILED: 'Условия для действия не выполнены: сначала выполните предыдущий шаг.',
  RATE_LIMITED: 'Слишком много запросов: попробуйте позже.',
  SAFETY_BLOCKED: 'Расчёт заблокирован правилами безопасности.',
  INTEGRATION_UNAVAILABLE: 'Внешний сервис недоступен: попробуйте позже.',
  INTERNAL_ERROR: 'На сервере произошла ошибка. Попробуйте позже.',
  NETWORK_ERROR: 'Сервер недоступен: проверьте, что API запущен (по умолчанию http://localhost:4000/api/v1).',
  RESPONSE_ERROR: 'Сервер вернул неожиданный ответ.',
};

/** Русский текст по умолчанию для кода ошибки (используется, когда сервер молчит). */
export function fallbackMessage(code: ApiErrorCode): string {
  return FALLBACK_MESSAGES[code] ?? 'Сервер вернул ошибку.';
}

/**
 * Ошибка API. `message` всегда на русском и пригоден для показа человеку.
 * `details` — то, что сервер положил в `error.details` (например blockedReasons у SAFETY_BLOCKED
 * или retryAfterSeconds у RATE_LIMITED).
 */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details: unknown;
  readonly requestId: string | null;
  /** true, если ответ 2xx/4xx пришёл с корректным телом ошибки сервера. */
  readonly fromServer: boolean;

  constructor(init: {
    code: ApiErrorCode;
    message: string;
    status: number;
    details?: unknown;
    requestId?: string | null;
    fromServer?: boolean;
  }) {
    super(init.message);
    this.name = 'ApiError';
    this.code = init.code;
    this.status = init.status;
    this.message = init.message;
    this.details = init.details;
    this.requestId = init.requestId ?? null;
    this.fromServer = init.fromServer ?? false;
  }

  get isUnauthorized(): boolean {
    return this.status === 401 || this.code === 'UNAUTHORIZED';
  }

  get isSafetyBlocked(): boolean {
    return this.code === 'SAFETY_BLOCKED';
  }

  get isNotFound(): boolean {
    return this.status === 404 || this.code === 'NOT_FOUND';
  }

  get isValidationError(): boolean {
    return this.code === 'VALIDATION_ERROR';
  }

  get isCsrfProblem(): boolean {
    return this.status === 403 && this.code === 'FORBIDDEN' && /csrf/i.test(this.message);
  }

  /** details.blockedReasons для SAFETY_BLOCKED (GET /nutrition/targets). */
  get blockedReasons(): string[] {
    const details = this.details as { blockedReasons?: unknown } | null | undefined;
    if (Array.isArray(details?.blockedReasons)) {
      return details.blockedReasons.filter((item): item is string => typeof item === 'string');
    }
    return [];
  }

  toJSON(): ApiErrorBody {
    return {
      code: this.code,
      message: this.message,
      ...(this.details === undefined ? {} : { details: this.details }),
      ...(this.requestId ? { requestId: this.requestId } : {}),
    };
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

/** Русская подпись любой ошибки для UI: текст API либо общая фраза. */
export function describeError(value: unknown): string {
  if (isApiError(value)) return value.message;
  if (value instanceof Error && value.message) return value.message;
  return 'Неизвестная ошибка. Попробуйте ещё раз.';
}
