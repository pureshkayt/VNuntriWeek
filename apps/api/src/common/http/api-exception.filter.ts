import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';

import { AppError, type ErrorCode } from '../errors/app-error.js';

interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

/** Единый формат ошибок для всех модулей API. */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('ApiException');

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request & { requestId?: string }>();
    const response = context.getResponse<Response>();
    const requestId = request.requestId;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = 'INTERNAL_ERROR';
    let message = 'Внутренняя ошибка сервера';
    let details: unknown;

    if (exception instanceof AppError) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.userMessage;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        message = typeof record.message === 'string' ? record.message : exception.message;
        details = record.errors ?? record.message;
      }
      code = status === HttpStatus.UNAUTHORIZED ? 'UNAUTHORIZED' : 'VALIDATION_ERROR';
    } else if (exception instanceof Error) {
      // Оригинальные тексты сторонних библиотек в ответ не выводим — только в лог.
      this.logger.error(`${exception.name}: ${exception.message}`, exception.stack);
    }

    if (status >= 500) {
      this.logger.error(`Ошибка ${status} ${request.method} ${request.url}: ${message}`);
    }

    const body: ErrorBody = { error: { code, message } };
    if (details !== undefined) body.error.details = details;
    if (requestId) body.error.requestId = requestId;

    response.status(status).json(body);
  }
}
