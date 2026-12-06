import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Прикладные ошибки API. Сервисы бросают их вместо «сырых» исключений,
 * чтобы ответ клиенту был одинаковым во всех модулях.
 */
export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PRECONDITION_FAILED'
  | 'RATE_LIMITED'
  | 'SAFETY_BLOCKED'
  | 'INTEGRATION_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export class AppError extends HttpException {
  /** Текст для клиента: HttpException перезаписывает message, поэтому держим отдельное поле. */
  readonly userMessage: string;

  constructor(
    readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    readonly details?: unknown,
  ) {
    super({ error: { code, message } }, status);
    this.name = 'AppError';
    this.userMessage = message;
  }
}

export const badRequest = (message: string, details?: unknown): AppError =>
  new AppError('VALIDATION_ERROR', message, HttpStatus.BAD_REQUEST, details);

export const unprocessable = (message: string, details?: unknown): AppError =>
  new AppError('VALIDATION_ERROR', message, HttpStatus.UNPROCESSABLE_ENTITY, details);

export const unauthorized = (message = 'Требуется вход'): AppError => new AppError('UNAUTHORIZED', message, HttpStatus.UNAUTHORIZED);

export const forbidden = (message = 'Недостаточно прав'): AppError => new AppError('FORBIDDEN', message, HttpStatus.FORBIDDEN);

export const notFound = (message = 'Не найдено'): AppError => new AppError('NOT_FOUND', message, HttpStatus.NOT_FOUND);

export const conflict = (message: string, details?: unknown): AppError =>
  new AppError('CONFLICT', message, HttpStatus.CONFLICT, details);

export const preconditionFailed = (message: string, details?: unknown): AppError =>
  new AppError('PRECONDITION_FAILED', message, HttpStatus.PRECONDITION_FAILED, details);

/** Блокировка по правилам безопасности здоровья (несовершеннолетний, беременность, РПП и т. п.). */
export const safetyBlocked = (message: string, details?: unknown): AppError =>
  new AppError('SAFETY_BLOCKED', message, HttpStatus.CONFLICT, details);

export const rateLimited = (message: string, retryAfterSeconds: number): AppError =>
  new AppError('RATE_LIMITED', message, HttpStatus.TOO_MANY_REQUESTS, { retryAfterSeconds });

/** Внешний интеграционный доступ отсутствует — честно сообщаем, а не подменяем данными. */
export const integrationUnavailable = (message: string, details?: unknown): AppError =>
  new AppError('INTEGRATION_UNAVAILABLE', message, HttpStatus.SERVICE_UNAVAILABLE, details);
