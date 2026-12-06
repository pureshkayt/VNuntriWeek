import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { forbidden } from '../errors/app-error.js';
import { safeEqual } from '../security/crypto.js';
import { SESSION } from '@nutriweek/shared';

import type { AuthenticatedRequest } from './types.js';

/**
 * CSRF double-submit: значение из заголовка x-csrf-token должно совпадать со значением,
 * выданным вместе с сессией. Применяется только к запросам с активной сессией:
 * вход и регистрация выполняются ещё без сессии.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const method = request.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
    if (!request.cookies?.[SESSION.cookieName]) return true;

    const header = request.headers[SESSION.csrfHeaderName];
    const headerValue = Array.isArray(header) ? header[0] : header;
    const expected = request.csrfToken ?? request.cookies?.[SESSION.csrfCookieName];

    if (!headerValue || !expected || !safeEqual(headerValue, expected)) {
      throw forbidden('Требуется CSRF-токен в заголовке x-csrf-token');
    }
    return true;
  }
}
