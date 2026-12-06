import { Inject, Injectable, Logger } from '@nestjs/common';
import type { NextFunction, Response } from 'express';

import { CONFIG_TOKEN, type ConfigService } from '../config/config.service.js';
import { newRequestId } from '../security/crypto.js';
import type { AuthenticatedRequest } from '../auth/types.js';

export const REQUEST_ID_KEY = 'requestId';

/** Сквозной идентификатор запроса: приходит из заголовка или генерируется. */
@Injectable()
export class RequestIdMiddleware {
  private readonly logger = new Logger('http');

  constructor(@Inject(CONFIG_TOKEN) private readonly config: ConfigService) {}

  use(request: AuthenticatedRequest, response: Response, next: NextFunction): void {
    const header = this.config.env.REQUEST_ID_HEADER;
    const incoming = request.headers[header];
    const requestId = (Array.isArray(incoming) ? incoming[0] : incoming)?.slice(0, 64) || newRequestId();

    request.requestId = requestId;
    response.setHeader(header, requestId);

    const start = Date.now();
    response.on('finish', () => {
      const userId = request.user?.id ?? 'anon';
      this.logger.log(
        `${request.method} ${request.originalUrl} → ${response.statusCode} (${Date.now() - start} ms, ${userId})`,
      );
    });
    next();
  }
}
